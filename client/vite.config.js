import path from 'path';

export default {
  resolve: {
    alias: [
      { find: /^@hatch\/.*/, replacement: path.resolve(__dirname, 'src/mock-sdk.js') },
      { find: /^@space\/.*/, replacement: path.resolve(__dirname, 'src/mock-sdk.js') }
    ]
  }
};
