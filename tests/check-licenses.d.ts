declare module '*/scripts/check-licenses.mjs' {
  export interface LicenseEvaluation {
    allowed: boolean
    reason: string
  }

  export interface LicenseViolation {
    name: string
    version: string
    license: string
    reason: string
    dir: string
  }

  export interface LicenseScanResult {
    total: number
    violations: LicenseViolation[]
  }

  export function evaluateSpdxExpression(expr: string): LicenseEvaluation
  export function scanNodeModulesLicenses(rootDir: string): LicenseScanResult
}
