// Node가 직접 하는 바깥 연결 막기 (내 컴퓨터 안은 괜찮아요)
// 브라우저 잠금은 앱 화면만 막아요. 테스트(npm test)와 --extra 파일의 코드는 Node에서 바로 돌아서 여기서 따로 막아요
import net from "node:net";

const LOCAL = /^(localhost|127(\.\d+){3}|::1|\[::1\])$/i;
const connect = net.Socket.prototype.connect;
net.Socket.prototype.connect = function (...args) {
  const a = Array.isArray(args[0]) ? args[0][0] : args[0];
  const to = a && typeof a === "object" ? a : { port: a, host: typeof args[1] === "string" ? args[1] : undefined };
  const unix = to.path || (typeof a === "string" && Number.isNaN(Number(a)));
  if (unix || LOCAL.test(to.host || "localhost")) return connect.apply(this, args);
  this.destroy(Object.assign(new Error(`바깥 연결을 막았어요: ${to.host}`), { code: "EVERIFYBLOCKED" }));
  return this;
};
