import type { CurrencySettings } from "@/lib/budget";
// FormData 를 통째로 넘기지 않고 필요한 필드만 문자열로 꺼낸다.
export function readFields<K extends string>(
  formData: FormData,
  names: readonly K[],
): Record<K, string> {
  const out = {} as Record<K, string>;
  for (const name of names) {
    const value = formData.get(name);
    out[name] = typeof value === "string" ? value : "";
  }
  return out;
}

export function allowedOf(settings: CurrencySettings) {
  return {
    currency: settings.currency,
    localCurrency: settings.localCurrency,
  };
}
