/**
 * Code.gs
 * Web App 진입점 · 공통 · 트리거
 */

function doGet(e) {
  const t = HtmlService.createTemplateFromFile('index');
  return t.evaluate()
    .setTitle(CFG.APP_NAME)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

/** HTML 파일 조각 삽입 */
function include(filename) {
  return HtmlService.createHtmlOutputFromFile(filename).getContent();
}

/**
 * 트리거 설치 (한 번만 실행)
 *  - 매일 08:30 Follow-up 메일
 *  - 매일 00:10 운영 상태 갱신
 *  - 매월 1일 휴면 고객 전환
 */
function installTriggers() {
  ScriptApp.getProjectTriggers().forEach(t => ScriptApp.deleteTrigger(t));

  ScriptApp.newTrigger('sendFollowUpMail').timeBased().atHour(8).nearMinute(30).everyDays(1).create();
  ScriptApp.newTrigger('refreshOperationStatus').timeBased().atHour(0).nearMinute(10).everyDays(1).create();
  ScriptApp.newTrigger('monthlyMaintenance').timeBased().onMonthDay(1).atHour(1).create();

  return ScriptApp.getProjectTriggers().length;
}

function monthlyMaintenance() {
  markDormantAccounts(6);
}

/**
 * Gmail 연동 (Phase 3)
 * 대표메일함에서 특정 라벨이 붙은 메일을 읽어 도입문의로 등록한다.
 * 라벨명은 스크립트 속성 LEAD_GMAIL_LABEL 로 지정 (기본: CRM/도입문의)
 */
function importLeadsFromGmail() {
  const label = PropertiesService.getScriptProperties().getProperty('LEAD_GMAIL_LABEL') || 'CRM/도입문의';
  const threads = GmailApp.search('label:' + label + ' is:unread', 0, 20);
  let n = 0;

  threads.forEach(th => {
    const msg = th.getMessages()[0];
    const body = msg.getPlainBody();
    const pick = re => { const m = body.match(re); return m ? m[1].trim() : ''; };

    try {
      createLead({
        inquiryDate: msg.getDate(),
        source: '대표메일',
        product: pick(/플랫폼\s*[:：]\s*(.+)/),
        accountName: pick(/(?:회사|기관|학교)\s*(?:명)?\s*[:：]\s*(.+)/) || msg.getFrom(),
        accountType: '기타',
        contactName: pick(/(?:성명|이름|담당자)\s*[:：]\s*(.+)/) || '미확인',
        phone: pick(/(?:연락처|전화)\s*[:：]\s*(.+)/) || '000-0000-0000',
        email: pick(/(?:이메일|메일)\s*[:：]\s*(.+)/) || (msg.getFrom().match(/<(.+)>/) || [, msg.getFrom()])[1],
        inquiryContent: pick(/(?:문의\s*내용|내용)\s*[:：]\s*([\s\S]+)/) || msg.getSubject()
      });
      th.markRead();
      n++;
    } catch (err) {
      console.error('Lead 등록 실패: ' + err.message);
    }
  });
  return n;
}

/**
 * 랜딩페이지 폼 연동 (Phase 3)
 * Google Form 응답 시트에 onFormSubmit 트리거로 연결하거나,
 * 외부에서 doPost로 JSON을 보내면 도입문의가 등록된다.
 */
function doPost(e) {
  try {
    const data = JSON.parse(e.postData.contents);
    const token = PropertiesService.getScriptProperties().getProperty('WEBHOOK_TOKEN');
    if (token && data.token !== token) throw new Error('인증 실패');
    const lead = createLead({
      inquiryDate: new Date(),
      source: '랜딩페이지',
      product: data.product,
      accountName: data.company,
      accountType: data.accountType,
      contactName: data.name,
      phone: data.phone,
      email: data.email,
      inquiryContent: data.message
    });
    return ContentService.createTextOutput(JSON.stringify({ ok: true, leadId: lead.leadId }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ ok: false, error: err.message }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}
