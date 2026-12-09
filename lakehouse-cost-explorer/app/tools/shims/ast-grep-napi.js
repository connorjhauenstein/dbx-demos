// Deploy-bundle shim. AppKit statically imports @ast-grep/napi (a native module) only for dev-time code paths
// (serving type generation, the Vite source-location plugin). Production never calls it; fail loudly if it does.
const unavailable = () => {
  throw new Error('@ast-grep/napi is not included in the deploy bundle (dev-time only)');
};
export const Lang = new Proxy({}, { get: (_t, k) => String(k) });
export const parse = unavailable;
export default { Lang, parse };
