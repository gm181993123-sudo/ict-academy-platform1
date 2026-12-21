import path from 'path';

const autoMockPlugin = () => ({
  name: 'auto-mock-hatch',
  resolveId(source) {
    if (source.startsWith('@hatch/') || source.startsWith('@space/')) {
      return '\0mock:' + source;
    }
  },
  load(id) {
    if (id.startsWith('\0mock:')) {
      return 
        const handler = { get: () => () => Promise.resolve({ data: null, ok: true }) };
        const p = new Proxy(() => null, handler);
        export default p;
        export const createActionClient = () => p;
        export const createClient = () => p;
        export const useSpace = () => ({});
        export const useField = () => [null, () => {}];
        export const SpaceProvider = ({ children }) => children;
        export const PdfViewer = () => null;
        export const useAuth = () => ({ user: null, loading: false });
        export const useUser = () => null;
        export const useSession = () => ({ data: null, status: 'unauthenticated' });
        export const signIn = () => Promise.resolve();
        export const signOut = () => Promise.resolve();
      ;
    }
  }
});

export default {
  plugins: [autoMockPlugin()]
};
