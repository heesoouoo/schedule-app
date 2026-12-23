# KOSAC DP WBS

간트 일정을 보고 고치는 정적 웹 화면입니다. 일정 데이터는 별도의 비공개 저장소에 있으며, 이 저장소에는 넣지 않습니다.

- `config.js`: 데이터 저장소 위치
- `access.js`: 접속 키로 암호화한 토큰 (`admin.html`에서 생성)
- `admin.html`, `admin.js`: 관리 화면 (변경 내역, 기준·가정, 접속 키)
- `index.html`, `app.js`, `style.css`: 화면
- `exceljs.min.js`: 엑셀 내보내기 라이브러리 ExcelJS 4.4.0 (MIT, `exceljs.LICENSE.txt`). 시트 속성의 `outlinePr`와 `pageSetUpPr` 순서를 Excel 규격에 맞게 고친 사본이므로 원본으로 바꾸지 말 것

이 저장소에 쓰기 권한이 있는 사람은 화면 코드를 바꿀 수 있고, 바뀐 코드는 사용자의 토큰에 접근할 수 있습니다. 쓰기 권한은 관리자에게만 주세요.
