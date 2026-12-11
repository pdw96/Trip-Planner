import { sectionTitleClass } from "@/app/ui/styles";

// 2026-12-12 판에 앱 안 문의(#144)를 더한 판. 바뀐 곳: 2번 문의 줄, 4번 문의 파기, 12번·13번 문의 경로, 16번.
// 시행 뒤에 글을 고치면 새 판(새 파일)으로 낸다.
const TOC = [
  "개인정보의 처리 목적",
  "처리하는 개인정보의 항목, 법적 근거, 보유 기간",
  "만 14세 미만 아동의 개인정보",
  "개인정보의 파기",
  "개인정보의 제3자 제공",
  "개인정보 처리업무의 위탁",
  "개인정보의 국외 이전",
  "개인정보의 안전성 확보조치",
  "가명정보의 처리",
  "쿠키의 설치·운영과 거부",
  "지도 기능과 Google·네이버",
  "회원의 권리와 행사 방법",
  "개인정보 보호책임자",
  "권익침해 구제방법",
  "운영자가 스스로 정한 처리 기준",
  "처리방침의 변경",
];

const olClass = "flex list-decimal flex-col gap-1.5 pl-5";
const ulClass = "mt-1.5 flex list-disc flex-col gap-1 pl-5";
// 표는 가로 스크롤 없이 줄바꿈(좁은 화면에서 넘치지 않게).
const tableClass = "w-full table-fixed text-sm";
const cellClass = "break-words border border-rule p-2 text-left align-top";

function Section({
  n,
  title,
  children,
}: {
  n: number;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-3">
      <h2 id={`privacy-${n}`} className={`${sectionTitleClass} scroll-mt-4`}>
        {n}. {title}
      </h2>
      {children}
    </section>
  );
}

export function Policy20261213() {
  return (
    <div className="flex flex-col gap-8 text-[15px] leading-relaxed">
      <div className="flex flex-col gap-4">
        <h1 className="text-2xl font-bold">Trip Planner 개인정보 처리방침</h1>
        <p>
          Trip Planner(이하 "서비스")를 운영하는 박도원(이하 "운영자")은
          「개인정보 보호법」을 지키며 회원의 개인정보를 처리하고 안전하게
          관리합니다. 「개인정보 보호법」 제30조에 따라, 개인정보를 어떻게
          처리하고 보호하는지 알리고 관련 고충을 빠르게 처리하기 위해 이
          처리방침을 정해 공개합니다.
        </p>
      </div>

      <nav aria-label="목차" className="flex flex-col gap-2">
        <p className="font-bold">목차</p>
        <ol className={olClass}>
          {TOC.map((title, i) => (
            <li key={title}>
              <a
                href={`#privacy-${i + 1}`}
                className="underline underline-offset-4"
              >
                {title}
              </a>
            </li>
          ))}
        </ol>
      </nav>

      <Section n={1} title="개인정보의 처리 목적">
        <p>
          운영자는 다음 목적으로만 개인정보를 처리합니다. 목적이 바뀌면
          「개인정보 보호법」 제18조에 따라 필요한 조치를 합니다.
        </p>
        <ol className={olClass}>
          <li>
            회원 가입과 관리: 가입 의사 확인, Google 계정으로 본인 식별·로그인,
            회원 자격 유지, 회원 탈퇴 처리
          </li>
          <li>
            서비스 제공: 여행 계획(여행·장소·일정·숙소·예산·지출) 저장과 표시,
            함께하는 사람과 여행 나누기(초대·참여·나가기), 지도와 이동 시간
            표시, 환율 계산
          </li>
          <li>
            서비스 개선: 사람을 알아볼 수 없는 숫자(가입자 수, 기능을 쓴 여행 수
            같은 개수와 분포)로만 집계한 이용 통계
          </li>
          <li>안전한 운영: 서비스 오류의 원인 확인과 해결, 부정 이용 방지</li>
          <li>문의 대응: 개인정보·서비스 문의에 답하기</li>
        </ol>
      </Section>

      <Section n={2} title="처리하는 개인정보의 항목, 법적 근거, 보유 기간">
        <p>
          운영자는 다음 개인정보를 회원의 동의 없이, 서비스 이용 계약을 이행하기
          위해 처리합니다(법적 근거: 「개인정보 보호법」 제15조제1항제4호).
          동의를 받아 처리하는 개인정보는 없습니다.
        </p>
        <table className={tableClass}>
          <thead>
            <tr>
              <th className={`${cellClass} w-[24%]`}>구분</th>
              <th className={cellClass}>처리 항목</th>
              <th className={`${cellClass} w-[26%]`}>보유 기간</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className={cellClass}>Google 로그인으로 받는 정보</td>
              <td className={cellClass}>
                이름, 이메일 주소, 이메일 확인 여부, 프로필 사진 주소, Google
                계정 고유번호, Google 이 발급한 로그인 토큰(만료 시각과 허용
                범위 포함)
              </td>
              <td className={cellClass}>회원 탈퇴 시까지</td>
            </tr>
            <tr>
              <td className={cellClass}>회원이 입력하는 정보</td>
              <td className={cellClass}>
                여행(제목, 날짜, 메모), 장소(Google 장소 번호, 이름표, 좌표,
                분류, 메모, 나라·지역·도시), 일정(날짜, 제목, 장소, 메모, 완료
                여부, 순서, 개인 일정 여부와 만든 사람, 개인 일정에 넣은 장소의
                Google 장소 번호·이름표·좌표), 숙소(날짜, 장소), 예산(통화,
                금액, 나누는 방식, 현지 통화, 예정 환율), 내 예산(금액, 통화),
                지출(이름, 날짜, 예상 금액과 통화, 실제 금액과 통화, 결제일,
                환율과 그 출처, 모임 돈인지 내 돈인지와 내 돈의 주인)
              </td>
              <td className={cellClass}>
                회원 탈퇴 시까지(함께 쓰는 정보는 4번 참고). 개인 일정에 넣은
                장소의 Google 장소 번호와 좌표도 여행에 넣은 장소와 같은
                규칙으로 보관합니다.
              </td>
            </tr>
            <tr>
              <td className={cellClass}>함께하기에서 생기는 정보</td>
              <td className={cellClass}>
                함께하는 사람 관계와 참여 일시, 함께하는 사람의
                권한(보기만/고치기), 초대 링크 비밀값을 바꾼 값(해시)과 만든
                시각, 기록으로 남긴 여행의 함께 간 사람, 개인 일정에 함께 더한
                사람. 개인 일정은 만든 사람과 그 사람이 더한 사람만, 내 돈
                지출은 그 주인만 볼 수 있습니다.
              </td>
              <td className={cellClass}>회원 탈퇴 시까지</td>
            </tr>
            <tr>
              <td className={cellClass}>로그인 기록</td>
              <td className={cellClass}>
                세션 정보(세션 토큰, 만료 시각, 만든·고친 시각). 접속한 IP
                주소와 브라우저 정보는 저장하지 않습니다.
              </td>
              <td className={cellClass}>
                로그아웃하면 바로 삭제. 로그아웃하지 않은 기록은 유효
                기간(7일)이 지나면 매시간 돌아가는 정리 작업이 삭제
              </td>
            </tr>
            <tr>
              <td className={cellClass}>로그인 중 임시 정보</td>
              <td className={cellClass}>
                로그인 확인 값, 로그인 뒤 돌아갈 주소(초대 링크로 로그인하면
                초대 비밀값 포함)
              </td>
              <td className={cellClass}>
                10분이 지나면 쓸 수 없고, 매시간 돌아가는 정리 작업이 삭제
              </td>
            </tr>
            <tr>
              <td className={cellClass}>서비스 이용 중 자동으로 생기는 기록</td>
              <td className={cellClass}>
                요청한 주소와 시각, 접속 지역, IP 주소, 브라우저 정보, 오류의
                종류와 코드
              </td>
              <td className={cellClass}>30일</td>
            </tr>
            <tr>
              <td className={cellClass}>문의</td>
              <td className={cellClass}>
                이메일 문의: 보낸 이메일 주소, 문의 내용. 앱 안 문의(내 정보 →
                문의하기): 문의 내용, 고른 여행(고른 경우), 보낸 시각, 운영자의
                답과 답한 시각
              </td>
              <td className={cellClass}>
                답변을 마친 날부터 1년. 앱 안 문의는 회원이 지우거나 탈퇴하면
                바로 삭제
              </td>
            </tr>
          </tbody>
        </table>
        <p>
          회원 탈퇴 뒤에도 남는 기록은 4번에 적었습니다. 서비스는 주민등록번호
          같은 고유식별정보, 민감정보, 휴대전화번호, 결제 정보, 기기의 현재
          위치를 받지 않습니다.
        </p>
      </Section>

      <Section n={3} title="만 14세 미만 아동의 개인정보">
        <p>서비스는 만 14세 미만 아동의 개인정보를 처리하지 않습니다.</p>
      </Section>

      <Section n={4} title="개인정보의 파기">
        <ol className={olClass}>
          <li>
            회원이 탈퇴하면 그 회원의 개인정보를 데이터베이스에서 바로 지웁니다.
          </li>
          <li>
            문의는 2번 표의 보유 기간이 지나면 운영자가 지웁니다. 앱 안 문의는
            회원이 문의 화면에서 직접 지울 수 있습니다.
          </li>
          <li>
            로그인 기록과 로그인 중 임시 정보는 "2. 처리하는 개인정보의 항목,
            법적 근거, 보유 기간"의 표에 적은 보유 기간이 지나면 매시간 돌아가는
            정리 작업이 데이터베이스에서 지웁니다. 운영자는 정리 작업이 지운
            개수와 실행 시각을 기록해(회원 정보는 남기지 않음) 정리가 멈추지
            않았는지 확인합니다.
          </li>
          <li>
            백업: 데이터베이스에서 지운 정보(탈퇴한 회원의 정보, 회원이 화면에서
            지운 정보, 정리 작업이 지운 기록 등)는 장애에 대비한 데이터베이스
            백업에 최대 약 8일 동안 남고, 그 뒤 자동으로 없어집니다. 이 기간에는
            장애를 복구하기 위해 백업을 되살릴 수 있습니다. 백업은 서울에
            보관합니다.
          </li>
          <li>
            회원이 탈퇴한 뒤에도 다음 정보는 아래 기간 동안 남습니다.
            <ul className={ulClass}>
              <li>
                운영자의 데이터베이스 접속기록: 운영자가 데이터베이스에 접속해
                조회·수정한 기록을 「개인정보의 안전성 확보조치 기준」 제8조에
                따라 400일 동안 보관합니다. 운영자가 조회할 때 쓴 문장에 회원
                정보(예: 이메일 주소)가 들어가면 그 문장도 이 기간 동안
                남습니다. 이 기록은 다른 데이터와 따로, 고칠 수 없게 보관합니다.
              </li>
              <li>
                함께 쓰는 정보: 함께 가는 여행에 넣은 장소·모두의 일정·모임
                지출, 다른 사람에게 넘어간 여행의 제목·메모, 다른 사람이
                기록으로 남긴 여행에 들어간 사본은 남은 사람을 위해 남습니다. 이
                정보에는 작성자가 표시되지 않아 탈퇴한 회원과 이어지지 않습니다.
              </li>
            </ul>
          </li>
          <li>
            파기 방법: 데이터베이스의 개인정보는 해당 기록을 삭제합니다. 백업과
            기록은 위 보관 기간이 지나면 클라우드 서비스가 자동으로 지웁니다.
            종이 문서로 처리하는 개인정보는 없습니다.
          </li>
        </ol>
      </Section>

      <Section n={5} title="개인정보의 제3자 제공">
        <p>
          운영자는 회원의 개인정보를 제3자에게 제공하지 않습니다. 함께하는
          사람은 초대 링크로 같은 여행에 참여한 회원이며, 서로의 이름과 프로필
          사진, 그 여행에 넣은 내용을 봅니다.
        </p>
      </Section>

      <Section n={6} title="개인정보 처리업무의 위탁">
        <p>
          운영자는 서비스를 운영하기 위해 다음과 같이 개인정보 처리업무를 맡기고
          있습니다.
        </p>
        <table className={tableClass}>
          <thead>
            <tr>
              <th className={`${cellClass} w-[38%]`}>위탁받는 자(수탁자)</th>
              <th className={cellClass}>위탁하는 업무</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className={cellClass}>Google Cloud Korea LLC</td>
              <td className={cellClass}>
                데이터베이스와 백업, 운영자 접속기록의 보관(서울 리전)
              </td>
            </tr>
            <tr>
              <td className={cellClass}>Vercel Inc.</td>
              <td className={cellClass}>
                서비스 서버 실행(서울 리전)과 웹 호스팅, 요청·오류 기록의 보관
              </td>
            </tr>
          </tbody>
        </table>
        <p>
          수탁자가 바뀌면 이 처리방침으로 지체 없이 알립니다. 국외에서 처리하는
          부분은 7번에 적었습니다.
        </p>
      </Section>

      <Section n={7} title="개인정보의 국외 이전">
        <p>
          운영자는 서비스를 운영하기 위해 다음과 같이 개인정보를 국외에서
          처리하도록 맡기고 있습니다. 서비스 이용 계약을 이행하기 위해 필요한
          처리위탁·보관이며, 이 처리방침에 공개합니다(법적 근거: 「개인정보
          보호법」 제28조의8제1항제3호 가목).
        </p>
        <table className={tableClass}>
          <thead>
            <tr>
              <th className={`${cellClass} w-[34%]`}>구분</th>
              <th className={cellClass}>내용</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className={cellClass}>이전받는 자</td>
              <td className={cellClass}>
                Vercel Inc. (연락처: privacy@vercel.com)
              </td>
            </tr>
            <tr>
              <td className={cellClass}>이전되는 국가</td>
              <td className={cellClass}>미국</td>
            </tr>
            <tr>
              <td className={cellClass}>이전 시기와 방법</td>
              <td className={cellClass}>
                서비스를 이용할 때마다 네트워크로 전송
              </td>
            </tr>
            <tr>
              <td className={cellClass}>이전되는 항목</td>
              <td className={cellClass}>
                서비스 이용 중 자동으로 생기는 기록(요청한 주소와 시각, 접속
                지역, IP 주소, 브라우저 정보, 오류의 종류와 코드)
              </td>
            </tr>
            <tr>
              <td className={cellClass}>이용 목적</td>
              <td className={cellClass}>
                서비스 서버 실행과 웹 호스팅, 요청·오류 기록의 보관
              </td>
            </tr>
            <tr>
              <td className={cellClass}>보유·이용 기간</td>
              <td className={cellClass}>요청·오류 기록 30일</td>
            </tr>
            <tr>
              <td className={cellClass}>거부 방법과 효과</td>
              <td className={cellClass}>
                이 국외 이전은 서비스를 제공하는 데 꼭 필요합니다. 원하지 않으면
                '내 정보 → 회원 탈퇴'로 이용을 그만둘 수 있으며, 거부하면
                서비스를 이용할 수 없습니다.
              </td>
            </tr>
          </tbody>
        </table>
      </Section>

      <Section n={8} title="개인정보의 안전성 확보조치">
        <ol className={olClass}>
          <li>
            관리적 조치: 운영자 한 명이 개인정보를 처리합니다. 개발에 쓰는
            도구는 회원의 원본 정보에 접근하지 않고, 사람을 알아볼 수 없는
            통계만 봅니다.
          </li>
          <li>
            기술적 조치
            <ul className={ulClass}>
              <li>
                서비스 서버는 비밀번호 대신 클라우드 신원 인증으로만
                데이터베이스에 접속합니다.
              </li>
              <li>
                운영자의 데이터베이스 접속을 기록하고, 그 기록을 400일 동안 고칠
                수 없게 보관하며 매월 점검합니다.
              </li>
              <li>모든 통신은 암호화(HTTPS)합니다.</li>
              <li>
                데이터베이스와 백업, 접속기록은 클라우드 서비스(Google)가
                기본으로 암호화(AES-256)해 저장합니다.
              </li>
              <li>
                초대 링크의 비밀값은 원래 값을 알 수 없게 바꾼 값(해시)으로
                저장합니다. 다만 로그인하지 않은 채 초대 링크를 열어 로그인하면,
                로그인을 마칠 때까지 돌아갈 주소와 함께 비밀값이 로그인 임시
                정보에 담깁니다. 이 임시 정보는 10분이 지나면 쓸 수 없고, 매시간
                돌아가는 정리 작업이 지웁니다. 예전 모양의 초대 링크(주소에
                비밀값이 들어간 것)를 열면 그 주소가 요청 기록에 남을 수
                있습니다.
              </li>
              <li>
                서버 오류 기록에는 회원이 입력한 내용과 오류 메시지를 남기지
                않습니다.
              </li>
            </ul>
          </li>
          <li>
            물리적 조치: 서버와 데이터는 수탁자의 데이터센터에 있으며, 운영자가
            따로 관리하는 서버나 종이 문서는 없습니다.
          </li>
        </ol>
      </Section>

      <Section n={9} title="가명정보의 처리">
        <p>운영자는 가명정보를 처리하지 않습니다.</p>
      </Section>

      <Section n={10} title="쿠키의 설치·운영과 거부">
        <ol className={olClass}>
          <li>
            쿠키는 웹사이트가 회원의 브라우저에 저장하는 작은 정보로, 다음에
            접속할 때 브라우저가 서버로 보냅니다.
          </li>
          <li>
            서비스는 로그인을 유지하기 위한 쿠키(7일)와 로그인 과정을 확인하기
            위한 쿠키(5분)만 씁니다. 광고나 방문 분석을 위한 쿠키는 쓰지
            않습니다.
          </li>
          <li>
            브라우저 설정에서 쿠키 저장을 막거나, 쿠키를 남기지 않는
            창(시크릿·InPrivate·비밀 모드)을 쓸 수 있습니다. 쿠키 저장을 막으면
            로그인할 수 없고, 쿠키를 남기지 않는 창에서는 창을 닫으면 로그인이
            풀립니다.
            <ul className={ulClass}>
              <li>
                웹 브라우저 Chrome: 오른쪽 위 "⁝" 선택 {">"} 새 시크릿 창
                (단축키: Ctrl+Shift+N)
              </li>
              <li>
                웹 브라우저 Edge: 오른쪽 위 "‧‧‧" 선택 {">"} 새 InPrivate 창
                (단축키: Ctrl+Shift+N)
              </li>
              <li>모바일 Chrome: 오른쪽 위 "⁝" 선택 {">"} 새 시크릿 탭</li>
              <li>
                모바일 Safari: 기기 설정 {">"} 사파리(Safari) {">"} 모든 쿠키
                차단
              </li>
              <li>
                삼성 인터넷: 아래쪽 "탭" 아이콘 선택 {">"} 비밀 모드 켜기 {">"}{" "}
                시작
              </li>
            </ul>
          </li>
        </ol>
      </Section>

      <Section n={11} title="지도 기능과 Google·네이버">
        <p>
          여행 화면의 지도와 장소 검색은 Google 지도(Google Maps)의 기능과
          콘텐츠를 씁니다. 이 기능을 쓰면 회원의 브라우저가 Google 에 직접
          접속하며, Google 은 검색어, IP 주소, 지도 위치(위도·경도)를 받습니다.
          Google 지도 기능과 콘텐츠의 사용에는 Google 지도 추가 서비스
          약관(https://maps.google.com/help/terms_maps/)과 Google
          개인정보처리방침(https://policies.google.com/privacy)이 적용됩니다.
          장소의 좌표와 이동 시간을 구할 때 서버가 Google 에 장소 번호와 좌표를
          보내지만, 회원을 알아볼 수 있는 정보는 함께 보내지 않습니다.
        </p>
        <p>
          한국 장소의 이동 줄에서 네이버 길찾기를 누르면, 도착지 후보를 찾으려고
          서버가 네이버(NAVER Cloud)의 지역 검색에 그 장소의 이름표와 회원이
          장소에 직접 고른 지역 이름을 보냅니다. 회원을 알아볼 수 있는 정보는
          함께 보내지 않고, 받은 검색 결과는 저장하지 않습니다. 후보를 골라
          네이버 지도 앱이나 네이버 지도 웹으로 넘어가면 그 뒤에는 네이버의
          약관과 개인정보처리방침이 적용됩니다.
        </p>
      </Section>

      <Section n={12} title="회원의 권리와 행사 방법">
        <ol className={olClass}>
          <li>
            회원은 언제든지 자기 개인정보의 열람, 정정, 삭제, 처리 정지를 요구할
            수 있습니다.
          </li>
          <li>
            서비스 화면에서 직접 할 수 있는 것
            <ul className={ulClass}>
              <li>
                여행·장소·일정·예산·지출: 각 화면에서 보고, 고치고, 지웁니다.
              </li>
              <li>
                앱 안 문의: 내 정보 → 문의하기에서 보내고, 운영자의 답을 보고,
                지웁니다.
              </li>
              <li>
                이름·이메일: 내 정보 화면에서 봅니다. Google 계정에서 받은
                값이라 바꾸려면 13번 이메일로 요청합니다.
              </li>
              <li>
                회원 탈퇴: 내 정보 → 회원 탈퇴(웹 주소
                https://trip-planner-beta-pink.vercel.app/account). 마지막
                로그인이 하루보다 오래됐으면 Google 로 한 번 더 로그인해
                본인임을 확인합니다.
              </li>
            </ul>
          </li>
          <li>
            그 밖의 요구는 13번 이메일이나 앱 안 문의로 할 수 있으며, 받은
            날부터 10일 안에 답합니다.
          </li>
          <li>
            법정대리인이나 위임을 받은 사람을 통해서도 요구할 수 있습니다.
            이때는 「개인정보 처리 방법에 관한 고시」 별지 제11호 서식의
            위임장을 내야 합니다.
          </li>
          <li>
            열람과 처리 정지 요구는 「개인정보 보호법」 제35조제4항,
            제37조제2항에 따라 제한될 수 있습니다.
          </li>
          <li>
            운영자는 요구한 사람이 본인이거나 정당한 대리인인지 확인합니다.
          </li>
        </ol>
      </Section>

      <Section n={13} title="개인정보 보호책임자">
        <p>
          운영자는 개인정보 처리 업무를 총괄하고, 개인정보 관련 불만 처리와 피해
          구제를 위해 다음과 같이 개인정보 보호책임자를 두고 있습니다.
          개인정보와 관련한 모든 문의는 아래 이메일이나 앱의 내 정보 →
          문의하기로 보내 주세요. 지체 없이 답하겠습니다.
        </p>
        <ul className={ulClass}>
          <li>성명: 박도원</li>
          <li>직위: 운영자</li>
          <li>연락처(이메일): dowonpark.privacy@gmail.com</li>
        </ul>
      </Section>

      <Section n={14} title="권익침해 구제방법">
        <p>
          개인정보 침해에 대한 분쟁 해결이나 상담이 필요하면 다음 기관에 신청할
          수 있습니다.
        </p>
        <ol className={olClass}>
          <li>
            개인정보 분쟁조정위원회: (국번없이) 1833-6972 (www.kopico.go.kr)
          </li>
          <li>개인정보침해 신고센터: (국번없이) 118 (privacy.kisa.or.kr)</li>
          <li>경찰청: (국번없이) 182 (ecrm.police.go.kr)</li>
        </ol>
      </Section>

      <Section n={15} title="운영자가 스스로 정한 처리 기준">
        <ol className={olClass}>
          <li>운영자는 평소에 사람을 알아볼 수 없는 통계만 봅니다.</li>
          <li>
            회원의 원본 정보는 회원의 문의나 서비스 장애를 해결할 때, 필요한
            범위만 봅니다. 이때의 데이터베이스 접속은 8번에 적은 대로 기록되고
            점검됩니다.
          </li>
        </ol>
      </Section>

      <Section n={16} title="처리방침의 변경">
        <ol className={olClass}>
          <li>이 처리방침은 2026년 12월 13일부터 적용됩니다.</li>
          <li>
            바뀐 점: 앱 안에서 문의를 보내고 답을 받을 수 있게 되어, 앱 안
            문의의 처리 항목과 보유 기간, 문의 경로를 더했습니다(2번, 4번, 12번,
            13번).
          </li>
          <li>
            이전 처리방침:{" "}
            <a
              href="/privacy/2026-12-12"
              className="underline underline-offset-4"
            >
              2026년 12월 12일 판
            </a>
          </li>
        </ol>
      </Section>
    </div>
  );
}
