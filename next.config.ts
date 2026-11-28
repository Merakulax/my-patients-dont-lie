import type { NextConfig } from 'next'

const config: NextConfig = {
  devIndicators: false,
  serverExternalPackages: ['ws'],
}
export default config
