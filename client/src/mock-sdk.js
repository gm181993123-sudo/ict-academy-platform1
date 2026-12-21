import { QueryClient } from '@tanstack/react-query';

const handler = {
  get: () => () => Promise.resolve({ data: null, ok: true })
};
const dummyProxy = new Proxy(() => null, handler);

export default dummyProxy;
export const spaceQueryClient = new QueryClient();
export const createActionClient = () => dummyProxy;
export const createClient = () => dummyProxy;
export const useSpace = () => ({});
export const useField = () => [null, () => {}];
export const SpaceProvider = ({ children }) => children;
export const SafeAreaProvider = ({ children }) => children;
export const SafeAreaView = ({ children }) => children;
export const SafeAreaTopScrim = () => null;
export const SafeAreaBottomScrim = () => null;
export const TopScrim = () => null;
export const BottomScrim = () => null;
export const PdfViewer = () => null;
export const Viewer = () => null;
export const useAuth = () => ({ user: null, loading: false });
export const useUser = () => null;
export const useSession = () => ({ data: null, status: 'unauthenticated' });
export const actionFields = () => ({});
export const fileToBase64 = (file) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.readAsDataURL(file);
  reader.onload = () => resolve(reader.result);
  reader.onerror = (error) => reject(error);
});
