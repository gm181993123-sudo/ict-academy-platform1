import path from 'path';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default {
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: [
      { find: /^@hatch\/.*/, replacement: path.resolve(__dirname, 'src/mock-sdk.js') },
      { find: /^@space\/.*/, replacement: path.resolve(__dirname, 'src/mock-sdk.js') }
    ]
  }
};
