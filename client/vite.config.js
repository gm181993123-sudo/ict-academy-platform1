import path from 'path';
import tailwindcss from '@tailwindcss/vite';

export default {
  plugins: [tailwindcss()],
  resolve: {
    alias: [
      { find: /^@hatch\/.*/, replacement: path.resolve(__dirname, 'src/mock-sdk.js') },
      { find: /^@space\/.*/, replacement: path.resolve(__dirname, 'src/mock-sdk.js') }
    ]
  }
};
