/**
 * Code.gs
 * Web App 진입점 · 트리거 · 외부 연동
 */


/* ============================================================
 * Web App
 * ============================================================ */

function doGet(e) {

  /*
   * 기존 index.html은 그대로 유지하고,
   * WorkflowUI.html을 </body> 직전에 주입한다.
   *
   * 이렇게 하면 메인 UI 파일 전체를 다시 복사하지 않아도
   * 1~5단계 개선 기능만 독립적으로 관리할 수 있다.
   */
  const baseHtml =
    HtmlService
      .createTemplateFromFile(
        'index'
      )
      .evaluate()
      .getContent();


  const workflowHtml =
    HtmlService
      .createHtmlOutputFromFile(
        'WorkflowUI'
      )
      .getContent();


  const html =
    baseHtml.indexOf(
      '</body>'
    ) >= 0

      ? baseHtml.replace(
          '</body>',
          workflowHtml +
          '\n</body>'
        )

      : baseHtml +
        workflowHtml;


  return HtmlService
    .createHtmlOutput(
      html
    )
    .setTitle(
      CFG.APP_NAME
    )
    .addMetaTag(
      'viewport',
      'width=device-width, initial-scale=1'
    )
    .setXFrameOptionsMode(
      HtmlService
        .XFrameOptionsMode
        .ALLOWALL
    );
}


/** HTML 조각 include */
function include(filename) {

  return HtmlService
    .createHtmlOutputFromFile(
      filename
    )
    .getContent();
}



/* ============================================================
 * 자동 실행 Trigger
 * ============================================================ */

/**
 * 한 번만 실행.
 *
 * 10분마다:
 * 회사 공식 고객관리 Sheet
 * → LEADS 동기화
 *
 * 매일 08:30:
 * Follow-up 메일
 *
 * 매일 00:10:
 * 운영 상태 갱신
 *
 * 매월 1일:
 * 휴면 고객 갱신
 */
function installTriggers() {


  /*
   * 우리 CRM이 관리하는 Trigger만 삭제.
   *
   * 다른 Apps Script Trigger가 있다면
   * 건드리지 않는다.
   */
  const managed = [

    'syncInboundToLeads',

    'sendFollowUpMail',

    'refreshOperationStatus',

    'monthlyMaintenance'

  ];


  ScriptApp
    .getProjectTriggers()
    .forEach(
      trigger => {


        if (
          managed.indexOf(
            trigger.getHandlerFunction()
          ) >= 0
        ) {


          ScriptApp
            .deleteTrigger(
              trigger
            );

        }

      }
    );


  /*
   * 회사 공식 문의 Sheet → LEADS
   */

  ScriptApp
    .newTrigger(
      'syncInboundToLeads'
    )
    .timeBased()
    .everyMinutes(10)
    .create();


  /*
   * Follow-up
   */

  ScriptApp
    .newTrigger(
      'sendFollowUpMail'
    )
    .timeBased()
    .atHour(8)
    .nearMinute(30)
    .everyDays(1)
    .create();


  /*
   * 운영 상태
   */

  ScriptApp
    .newTrigger(
      'refreshOperationStatus'
    )
    .timeBased()
    .atHour(0)
    .nearMinute(10)
    .everyDays(1)
    .create();


  /*
   * 휴면 고객
   */

  ScriptApp
    .newTrigger(
      'monthlyMaintenance'
    )
    .timeBased()
    .onMonthDay(1)
    .atHour(1)
    .create();


  return ScriptApp
    .getProjectTriggers()
    .length;
}



/* ============================================================
 * 월간 Maintenance
 * ============================================================ */

function monthlyMaintenance() {

  markDormantAccounts(6);

}



/* ============================================================
 * Gmail 직접 수집
 *
 * 현재는 LEGACY / 예외처리용.
 *
 * 공식 운영에서는 자동 Trigger를 걸지 않는다.
 * ============================================================ */

/**
 * 권장 흐름:
 *
 * Contact / Landing
 * → Slack Workflow
 * → 회사 공식 Sheet
 * → syncInboundToLeads()
 *
 * Gmail과 공식 Sheet를 동시에 자동수집하면
 * 같은 문의가 중복될 수 있다.
 */
function importLeadsFromGmail() {


  const label =
    PropertiesService
      .getScriptProperties()
      .getProperty(
        'LEAD_GMAIL_LABEL'
      ) ||
    'CRM/도입문의';


  const threads =
    GmailApp.search(
      'label:' +
      label +
      ' is:unread',
      0,
      20
    );


  let count = 0;


  threads.forEach(
    thread => {


      const msg =
        thread
          .getMessages()[0];


      const body =
        msg.getPlainBody();


      const pick =
        regex => {

          const match =
            body.match(regex);

          return match
            ? match[1].trim()
            : '';

        };


      try {


        createLead({

          inquiryDate:
            msg.getDate(),

          source:
            '대표메일',

          product:
            pick(
              /플랫폼\s*[:：]\s*(.+)/
            ),

          accountName:
            pick(
              /(?:회사|기관|학교)\s*(?:명)?\s*[:：]\s*(.+)/
            ) ||
            msg.getFrom(),

          accountType:
            '기타',

          contactName:
            pick(
              /(?:성명|이름|담당자)\s*[:：]\s*(.+)/
            ) ||
            '미확인',

          phone:
            pick(
              /(?:연락처|전화)\s*[:：]\s*(.+)/
            ),

          email:
            pick(
              /(?:이메일|메일)\s*[:：]\s*(.+)/
            ) ||
            (
              msg
                .getFrom()
                .match(
                  /<(.+)>/
                ) ||
              [
                ,
                msg.getFrom()
              ]
            )[1],

          inquiryContent:
            pick(
              /(?:문의\s*내용|내용)\s*[:：]\s*([\s\S]+)/
            ) ||
            msg.getSubject()

        });


        thread.markRead();


        count++;


      } catch (error) {


        console.error(
          'Lead 등록 실패: ' +
          error.message
        );

      }

    }
  );


  return count;
}



/* ============================================================
 * Landing Page 직접 Webhook
 *
 * 현재는 LEGACY / 예외처리용.
 * ============================================================ */

function doPost(e) {


  try {


    const data =
      JSON.parse(
        e.postData.contents
      );


    const token =
      PropertiesService
        .getScriptProperties()
        .getProperty(
          'WEBHOOK_TOKEN'
        );


    if (
      token &&
      data.token !== token
    ) {


      throw new Error(
        '인증 실패'
      );

    }


    const lead =
      createLead({

        inquiryDate:
          new Date(),

        source:
          '랜딩페이지',

        product:
          data.product,

        accountName:
          data.company,

        accountType:
          data.accountType,

        contactName:
          data.name,

        phone:
          data.phone,

        email:
          data.email,

        projectType:
          data.projectType,

        inquiryType:
          data.inquiryType,

        purpose:
          data.purpose,

        requestedUseDate:
          data.requestedUseDate,

        expectedUserCount:
          data.expectedUserCount,

        requestedOption:
          data.option,

        inquiryContent:
          data.message,

        referenceNote:
          data.referenceNote,

        slackUrl:
          data.slackUrl,

        notionUrl:
          data.notionUrl

      });


    return ContentService
      .createTextOutput(
        JSON.stringify({

          ok:
            true,

          leadId:
            lead.leadId

        })
      )
      .setMimeType(
        ContentService
          .MimeType
          .JSON
      );


  } catch (error) {


    return ContentService
      .createTextOutput(
        JSON.stringify({

          ok:
            false,

          error:
            error.message

        })
      )
      .setMimeType(
        ContentService
          .MimeType
          .JSON
      );

  }
}