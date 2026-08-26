/**
 * ExportService.gs
 * 매출 분석 CSV / PDF 내보내기
 *
 * 현재 '매출 분석' 화면에 적용된 필터를 그대로 사용한다.
 */

function exportSalesAnalysisFile(
  filter,
  format
) {
  format =
    String(
      format || ''
    )
      .toLowerCase();

  if (
    [
      'csv',
      'pdf'
    ]
      .indexOf(format) < 0
  ) {
    throw new Error(
      '지원하지 않는 내보내기 형식입니다.'
    );
  }

  const data =
    getSalesAnalysis(
      filter || {}
    );

  return format === 'csv'
    ? exportSalesCsv_(data)
    : exportSalesPdf_(data);
}


function exportSalesCsv_(data) {
  const headers = [
    '매출일',
    '계약번호',
    '고객사',
    '고객유형',
    '제품/서비스',
    '담당자',
    '매출액'
  ];

  const rows =
    (data.details || [])
      .map(r=>[
        r.salesDate || '',
        r.contractNumber ||
          r.contractId ||
          '',
        r.accountName || '',
        r.accountType || '',
        r.product || '',
        r.ownerName || '',
        num_(r.amount)
      ]);

  const csv =
    [headers]
      .concat(rows)
      .map(
        row =>
          row
            .map(csvCell_)
            .join(',')
      )
      .join('\r\n');

  const name =
    '매출분석_' +
    data.applied.startDate +
    '_' +
    data.applied.endDate +
    '.csv';

  const blob =
    Utilities.newBlob(
      '\uFEFF' + csv,
      'text/csv;charset=utf-8',
      name
    );

  return encodedDownload_(
    blob,
    name
  );
}


function csvCell_(value) {
  const s =
    String(
      value === null ||
      value === undefined
        ? ''
        : value
    );

  return (
    '"' +
    s.replace(
      /"/g,
      '""'
    ) +
    '"'
  );
}


function exportSalesPdf_(data) {
  const applied =
    data.applied || {};

  const summary =
    data.summary || {};

  const doc =
    DocumentApp.create(
      'TEMP_매출분석_' +
      new Date().getTime()
    );

  const body =
    doc.getBody();

  body
    .appendParagraph(
      '매출 분석 보고서'
    )
    .setHeading(
      DocumentApp
        .ParagraphHeading
        .HEADING1
    );

  body.appendParagraph(
    '기간: ' +
    (
      applied.startDate ||
      '-'
    ) +
    ' ~ ' +
    (
      applied.endDate ||
      '-'
    )
  );

  const filterText = [
    applied.product
      ? '제품 ' +
        applied.product
      : '전체 제품',

    applied.accountType
      ? '고객유형 ' +
        applied.accountType
      : '전체 고객유형',

    applied.ownerId
      ? '담당자 필터 적용'
      : '전체 담당자',

    applied.groupBy === 'week'
      ? '주간 집계'
      : applied.groupBy === 'year'
        ? '연간 집계'
        : '월간 집계'
  ]
    .join(' · ');

  body.appendParagraph(
    filterText
  );

  body.appendParagraph('');

  body
    .appendParagraph(
      '핵심 지표'
    )
    .setHeading(
      DocumentApp
        .ParagraphHeading
        .HEADING2
    );

  body.appendTable([
    [
      '선택기간 매출',
      salesWon_(
        summary.total
      )
    ],
    [
      '계약/매출 건수',
      String(
        summary.count || 0
      ) +
      '건'
    ],
    [
      '평균 계약금액',
      salesWon_(
        summary.average
      )
    ],
    [
      '직전 동일기간 매출',
      salesWon_(
        summary.previousTotal
      )
    ],
    [
      '직전 기간 대비',
      summary.changeRate === null ||
      summary.changeRate === undefined
        ? '-'
        : String(
            summary.changeRate
          ) +
          '%'
    ]
  ]);

  body.appendParagraph('');

  body
    .appendParagraph(
      '제품별 매출'
    )
    .setHeading(
      DocumentApp
        .ParagraphHeading
        .HEADING2
    );

  const productRows =
    [
      [
        '제품',
        '매출액',
        '비중'
      ]
    ]
      .concat(
        (
          data.byProduct ||
          []
        )
          .map(r=>[
            r.product || '-',
            salesWon_(r.amount),
            String(
              r.share || 0
            ) +
            '%'
          ])
      );

  body.appendTable(
    productRows
  );

  body.appendParagraph('');

  body
    .appendParagraph(
      '고객사 매출 TOP 10'
    )
    .setHeading(
      DocumentApp
        .ParagraphHeading
        .HEADING2
    );

  const accountRows =
    [
      [
        '고객사',
        '유형',
        '제품/서비스',
        '담당자',
        '매출액'
      ]
    ]
      .concat(
        (
          data.topAccounts ||
          []
        )
          .map(r=>[
            r.accountName || '-',
            r.accountType || '-',
            r.products || '-',
            r.owners || '-',
            salesWon_(r.amount)
          ])
      );

  body.appendTable(
    accountRows
  );

  body.appendParagraph('');

  body
    .appendParagraph(
      '상세 매출 내역'
    )
    .setHeading(
      DocumentApp
        .ParagraphHeading
        .HEADING2
    );

  const detailRows =
    [
      [
        '매출일',
        '계약번호',
        '고객사',
        '제품/서비스',
        '담당자',
        '매출액'
      ]
    ]
      .concat(
        (
          data.details ||
          []
        )
          .slice(
            0,
            100
          )
          .map(r=>[
            r.salesDate || '-',
            r.contractNumber ||
              r.contractId ||
              '-',
            r.accountName || '-',
            r.product || '-',
            r.ownerName || '-',
            salesWon_(r.amount)
          ])
      );

  body.appendTable(
    detailRows
  );

  if (
    (
      data.details ||
      []
    ).length > 100
  ) {
    body.appendParagraph(
      '※ 상세 내역은 PDF에서 상위 100건만 표시됩니다. 전체 원본은 CSV를 사용해 주세요.'
    );
  }

  doc.saveAndClose();

  const file =
    DriveApp.getFileById(
      doc.getId()
    );

  const name =
    '매출분석_' +
    applied.startDate +
    '_' +
    applied.endDate +
    '.pdf';

  const blob =
    file
      .getAs(
        MimeType.PDF
      )
      .setName(name);

  const result =
    encodedDownload_(
      blob,
      name
    );

  file.setTrashed(true);

  return result;
}


function salesWon_(value) {
  return (
    num_(value)
      .toLocaleString(
        'ko-KR'
      ) +
    '원'
  );
}


function encodedDownload_(
  blob,
  name
) {
  return {
    name:name,

    mimeType:
      blob.getContentType(),

    base64:
      Utilities.base64Encode(
        blob.getBytes()
      )
  };
}