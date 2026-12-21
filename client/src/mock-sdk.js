const handler = {
  get: () => () => Promise.resolve({ data: null, ok: true })
};
const dummyProxy = new Proxy(() => {}, handler);

export default dummyProxy;
export const createActionClient = () => dummyProxy;
export const createClient = () => dummyProxy;
export const useSpace = () => ({});
export const useField = () => [null, () => {}];
export const SpaceProvider = ({ children }) => children;
export const PdfViewer = () => null;
export const Viewer = () => null;
export const FileViewer = () => null;
export const useAuth = () => ({ user: null, loading: false });
export const useUser = () => null;
