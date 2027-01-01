// 한 화면에서 동시에 돌아온 탭 이벤트는 같은 조회를 기다린다.
// 저장이나 새 서버 화면이 끼어들면 이전 응답을 버린다. 완료된 응답은 캐시하지 않는다.
export function refreshFlight() {
  let current: AbortController | undefined;
  function invalidate() {
    current?.abort();
    current = undefined;
  }
  return {
    invalidate,
    async run(read: (signal: AbortSignal) => Promise<void>) {
      if (current) return;
      const ticket = new AbortController();
      current = ticket;
      try {
        await read(ticket.signal);
      } finally {
        if (current === ticket) current = undefined;
      }
    },
  };
}
