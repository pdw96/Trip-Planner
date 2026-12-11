// 문의 화면의 날짜 표시: 한국 시간 "12월 11일".
const formatter = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul",
  month: "long",
  day: "numeric",
});

export function inquiryDate(date: Date): string {
  return formatter.format(date);
}
