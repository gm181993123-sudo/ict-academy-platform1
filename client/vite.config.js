export default {
  build: {
    rollupOptions: {
      external: [/^@hatch\/.*/, /^@space\/.*/]
    }
  }
};
