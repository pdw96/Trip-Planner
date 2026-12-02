/**
 * 처음 속성을 읽을 때 `create()` 로 실제 객체를 만들고, 이후에는 그 객체에 위임한다.
 * `create()` 가 던지면 그 오류는 사용하는 자리에서 나고, 다음 사용 때 다시 시도한다.
 *
 * `next build` 는 라우트 설정을 모으려고 모든 라우트 모듈을 불러온다. 모듈 최상위에서
 * 환경 변수를 요구하면 그 변수가 없는 빌드(프리뷰)가 멈추므로 확인을 사용 시점으로 미룬다(#154).
 */
export function lazyProxy<T extends object>(create: () => T): T {
  let instance: T | undefined;
  const real = (): T => {
    instance ??= create();
    return instance;
  };
  return new Proxy({} as T, {
    get(_target, prop) {
      const target = real();
      const value = Reflect.get(target, prop, target);
      return typeof value === "function" ? value.bind(target) : value;
    },
    has(_target, prop) {
      return Reflect.has(real(), prop);
    },
  });
}
