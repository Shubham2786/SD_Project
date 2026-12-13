import type { Config } from 'tailwindcss';
import * as path from 'path';

const config: Config = {
  content: [path.join(__dirname, 'src/**/*.{ts,tsx}')],
  theme: {
    extend: {},
  },
  plugins: [],
};

export default config;
