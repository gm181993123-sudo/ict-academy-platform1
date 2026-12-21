import path from 'path';

export default {
  resolve: {
    alias: [
      {
        find: /^@hatch\/.*/,
        replacement: 'data:text/javascript,export default {}; export const useSpace = () => ({}); export const useField = () => [null, () => {}]; export const SpaceProvider = ({children}) => children;'
      },
      {
        find: /^@space\/.*/,
        replacement: 'data:text/javascript,export default {};'
      }
    ]
  }
};
