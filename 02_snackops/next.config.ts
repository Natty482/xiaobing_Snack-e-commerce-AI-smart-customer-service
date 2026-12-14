import type { NextConfig } from 'next';
const config: NextConfig = {
  turbopack: { root: process.cwd() },
  outputFileTracingIncludes: { '/*': ['./data/*.json', './skills/*.md'] },
};
export default config;
