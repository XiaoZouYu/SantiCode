import { existsSync } from 'node:fs'
import { mkdir } from 'node:fs/promises'
import path from 'node:path'

const desktopRoot = path.resolve(import.meta.dir, '..')
const repoRoot = path.resolve(desktopRoot, '..')
const binariesDir = path.join(desktopRoot, 'src-tauri', 'binaries')

const targetTriple =
  process.env.SIDECAR_TARGET_TRIPLE ||
  process.env.TAURI_ENV_TARGET_TRIPLE ||
  process.env.CARGO_BUILD_TARGET ||
  (await detectHostTriple())

const bunTarget = mapTargetTripleToBun(targetTriple)

const EXTERNAL_DEPENDENCIES = [
  '@opentelemetry/exporter-trace-otlp-grpc',
  '@opentelemetry/exporter-trace-otlp-http',
  '@opentelemetry/exporter-trace-otlp-proto',
  '@opentelemetry/exporter-logs-otlp-grpc',
  '@opentelemetry/exporter-logs-otlp-http',
  '@opentelemetry/exporter-logs-otlp-proto',
  '@opentelemetry/exporter-metrics-otlp-grpc',
  '@opentelemetry/exporter-metrics-otlp-http',
  '@opentelemetry/exporter-metrics-otlp-proto',
  '@opentelemetry/exporter-prometheus',
  '@aws-sdk/client-bedrock',
  '@aws-sdk/client-sts',
  '@anthropic-ai/bedrock-sdk',
  '@anthropic-ai/foundry-sdk',
  '@anthropic-ai/vertex-sdk',
  '@azure/identity',
  '@anthropic-ai/mcpb',
  'fflate',
  'sharp',
  'react-devtools-core',
]

console.log('[build-sidecars] scanning for missing imports...')
const scanProc = Bun.spawn(
  ['bun', 'run', path.join(desktopRoot, 'scripts/scan-missing-imports.ts')],
  { cwd: repoRoot, stdout: 'inherit', stderr: 'inherit' },
)
const scanExit = await scanProc.exited
if (scanExit !== 0) {
  throw new Error(`[build-sidecars] scan-missing-imports failed (exit ${scanExit})`)
}

await mkdir(binariesDir, { recursive: true })

await compileExecutable({
  entrypoint: path.join(desktopRoot, 'sidecars/santicode-sidecar.ts'),
  outfileBase: path.join(binariesDir, `santicode-sidecar-${targetTriple}`),
  productName: 'Claude Code Sidecar',
  bunTarget,
})

console.log(`[build-sidecars] Built desktop sidecar for ${targetTriple} (${bunTarget})`)

async function detectHostTriple() {
  const platform = process.platform
  const arch = process.arch

  if (platform === 'darwin') {
    if (arch === 'arm64') return 'aarch64-apple-darwin'
    if (arch === 'x64') return 'x86_64-apple-darwin'
  }

  if (platform === 'win32') {
    if (arch === 'x64') return 'x86_64-pc-windows-msvc'
    if (arch === 'arm64') return 'aarch64-pc-windows-msvc'
  }

  if (platform === 'linux') {
    if (arch === 'x64') return 'x86_64-unknown-linux-gnu'
    if (arch === 'arm64') return 'aarch64-unknown-linux-gnu'
  }

  throw new Error(`[build-sidecars] Unsupported host platform/arch: ${platform}/${arch}`)
}

function mapTargetTripleToBun(triple: string) {
  switch (triple) {
    case 'aarch64-apple-darwin':
      return 'bun-darwin-arm64'
    case 'x86_64-apple-darwin':
      return 'bun-darwin-x64'
    case 'x86_64-pc-windows-msvc':
      // Use the baseline Windows runtime so older x64 CPUs do not crash before
      // the desktop app can capture useful sidecar startup diagnostics.
      return 'bun-windows-x64-baseline'
    case 'aarch64-pc-windows-msvc':
      return 'bun-windows-arm64'
    case 'x86_64-unknown-linux-gnu':
      return 'bun-linux-x64-baseline'
    case 'aarch64-unknown-linux-gnu':
      return 'bun-linux-arm64'
    case 'x86_64-unknown-linux-musl':
      return 'bun-linux-x64-musl'
    case 'aarch64-unknown-linux-musl':
      return 'bun-linux-arm64-musl'
    default:
      throw new Error(`[build-sidecars] Unsupported target triple: ${triple}`)
  }
}

async function compileExecutable({
  entrypoint,
  outfileBase,
  productName,
  bunTarget,
}: {
  entrypoint: string
  outfileBase: string
  productName: string
  bunTarget: string
}) {
  const compileExecutablePath = resolveCompileExecutablePath(bunTarget)
  if (compileExecutablePath) {
    await compileExecutableWithCli({
      entrypoint,
      outfileBase,
      productName,
      compileExecutablePath,
    })
    return
  }

  const result = await Bun.build({
    entrypoints: [entrypoint],
    minify: { whitespace: true, identifiers: true, syntax: true },
    sourcemap: 'none',
    target: 'bun',
    external: EXTERNAL_DEPENDENCIES,
    compile: {
      target: bunTarget,
      outfile: outfileBase,
      autoloadTsconfig: true,
      autoloadPackageJson: true,
      windows: {
        title: productName,
        publisher: 'Claude Code',
        description: productName,
        hideConsole: true,
      },
    },
  })

  if (!result.success) {
    const logs = result.logs.map((log) => log.message).join('\n')
    throw new Error(`[build-sidecars] Failed to compile ${productName}:\n${logs}`)
  }

  const outputPath = result.outputs[0]?.path ?? outfileBase
  console.log(`[build-sidecars] ${productName} -> ${outputPath}`)

  if (process.platform === 'darwin') {
    await adHocSignMacBinary(outputPath)
  }
}

function resolveCompileExecutablePath(bunTarget: string): string | null {
  const configured = process.env.SIDECAR_COMPILE_EXECUTABLE_PATH
  if (configured) {
    if (!existsSync(configured)) {
      throw new Error(`[build-sidecars] SIDECAR_COMPILE_EXECUTABLE_PATH does not exist: ${configured}`)
    }
    return configured
  }

  if (process.platform !== 'win32' || bunTarget !== 'bun-windows-x64-baseline') {
    return null
  }

  const candidates = [
    path.resolve(repoRoot, '..', '.tools/node_modules/@oven/bun-windows-x64-baseline/bin/bun.exe'),
    path.resolve(repoRoot, 'node_modules/@oven/bun-windows-x64-baseline/bin/bun.exe'),
    path.resolve(desktopRoot, 'node_modules/@oven/bun-windows-x64-baseline/bin/bun.exe'),
    process.execPath,
  ]

  return candidates.find(candidate => existsSync(candidate)) ?? null
}

async function compileExecutableWithCli({
  entrypoint,
  outfileBase,
  productName,
  compileExecutablePath,
}: {
  entrypoint: string
  outfileBase: string
  productName: string
  compileExecutablePath: string
}) {
  const outfile = process.platform === 'win32' && !outfileBase.toLowerCase().endsWith('.exe')
    ? `${outfileBase}.exe`
    : outfileBase
  const args = [
    'build',
    entrypoint,
    '--target=bun',
    '--compile',
    `--compile-executable-path=${compileExecutablePath}`,
    '--compile-autoload-tsconfig',
    '--compile-autoload-package-json',
    `--outfile=${outfile}`,
    '--minify',
    '--sourcemap=none',
    `--windows-title=${productName}`,
    '--windows-publisher=Claude Code',
    `--windows-description=${productName}`,
    '--windows-hide-console',
    ...EXTERNAL_DEPENDENCIES.map(dependency => `--external=${dependency}`),
  ]

  console.log(`[build-sidecars] compiling with ${compileExecutablePath}`)
  const proc = Bun.spawn([process.execPath, ...args], {
    cwd: repoRoot,
    stdout: 'inherit',
    stderr: 'inherit',
  })
  const exitCode = await proc.exited
  if (exitCode !== 0) {
    throw new Error(`[build-sidecars] Failed to compile ${productName} (exit ${exitCode})`)
  }
  console.log(`[build-sidecars] ${productName} -> ${outfile}`)
}

async function adHocSignMacBinary(outputPath: string) {
  console.log(`[build-sidecars] ad-hoc signing ${outputPath} for macOS ...`)
  const strip = Bun.spawn(['codesign', '--remove-signature', outputPath], {
    stdout: 'inherit',
    stderr: 'inherit',
  })
  await strip.exited

  const sign = Bun.spawn(
    ['codesign', '--sign', '-', '--force', '--timestamp=none', outputPath],
    { stdout: 'inherit', stderr: 'inherit' },
  )
  const signExit = await sign.exited
  if (signExit !== 0) {
    throw new Error(`[build-sidecars] ad-hoc codesign failed for ${outputPath} (exit ${signExit})`)
  }
  console.log(`[build-sidecars] ad-hoc signed ${outputPath}`)
}
