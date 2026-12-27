export const getAuth = () => ({ currentUser: { uid: "u1", email: "t@x.com", getIdToken: async () => "test-token" } });
export const setPersistence = async () => {};
export const browserLocalPersistence = {};
// ?login=1 이면 로그아웃된 채로 시작하고, 로그인은 늘 틀렸다고 해요 (로그인 오류 문구 점검용)
const OUT = new URLSearchParams(location.search).has("login");
export const signInWithEmailAndPassword = async () => { if (OUT) throw { code: "auth/invalid-credential" }; };
export const signOut = async () => {};
export const onAuthStateChanged = (a, cb) => { const t = setTimeout(() => cb(OUT ? null : { email: "t@x.com", uid: "u1" }), 10); return () => clearTimeout(t); };
