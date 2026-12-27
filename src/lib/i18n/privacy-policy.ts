import type { Locale } from './messages';

export type PrivacySectionId = 'device' | 'never' | 'storage' | 'analytics' | 'independence';

export interface PrivacySection {
  id: PrivacySectionId;
  title: string;
  paragraphs: readonly string[];
  items?: readonly string[];
  note?: string;
}

export interface PrivacyPolicy {
  lead: string;
  device: { title: string; paragraphs: readonly string[] };
  never: { title: string; lead: string; items: readonly string[] };
  storage: { title: string; paragraphs: readonly string[] };
  analytics: { title: string; lead: string; items: readonly string[]; optOut: string; off: string };
  independence: { title: string; statement: string; trademark: string };
}

export const privacyPolicy: Record<Locale, PrivacyPolicy> = {
  zh: {
    lead: '你的听歌数据只属于你。下面写清楚本站会做什么，以及绝不会碰什么。',
    device: {
      title: '本地处理',
      paragraphs: [
        '报告完全在你的浏览器内生成。',
        '连接 Apple Music 时，浏览器通过 MusicKit 直接向 Apple 读取你的 Replay 榜单，不经过我们的服务器。',
        '导入的播放历史 ZIP / CSV 文件只在本机解压和分析，绝不会上传到任何服务器。',
        '启用封面查询后，浏览器将当年所有歌曲的公开曲目 ID 直接发送给 Apple。仅在你选择按歌名查找时，才会将缺少封面的歌名和艺人或专辑名发给 Apple。两种方式都不发送播放次数或时间。',
      ],
    },
    never: {
      title: '绝不收集的内容',
      lead: '本站服务器不会接收或存储以下信息。',
      items: ['Apple 账户凭据', '歌曲、专辑或艺人名称', '播放历史文件的内容', '你输入的任何文字', '屏幕录像'],
    },
    storage: {
      title: '本地存储与连接',
      paragraphs: [
        '为免去每次重新登录，Apple Music 会话令牌会保存在本浏览器的 localStorage 中，最长 30 天，同时保存的还有你的语言偏好。',
        '为了在首页展示你的专辑，浏览器会随会话保存最多 48 张 Replay 封面的图片地址和底色。',
        '断开连接会立即清除已保存的会话。在浏览器中清除本站数据即可删除全部内容。',
      ],
    },
    analytics: {
      title: '匿名使用统计',
      lead: '为了解哪些页面好用、哪里出了问题，本站会把使用事件发送到自己的接口，再转交 PostHog。事件只关联一个随机编号，包括：',
      items: [
        '本浏览器最多保留 30 天的随机访客编号、首次访问来源和最近一次可识别的来源类别',
        '本次访问的来源类别、推广标签和短链接对应的渠道',
        '粗略的听歌画像类别、页面版本及显示过的操作提示与预览',
        '前台停留时间、按钮与标签操作及其间隔',
        '粗网格上的手势轨迹',
        '控件类型和位置、连接进度、保存或分享操作及系统返回结果',
        '页面加载和交互性能、耗时、异常类型及本站代码位置',
        '语言、设备类型、浏览器和操作系统',
        '根据网络推断的大致地区、城市和时区',
      ],
      optOut: '待发送的统计事件会暂存在当前标签页的 sessionStorage 中，只在 5 分钟内重试。开启全球隐私控制（GPC）或请勿追踪（DNT）后，统计会立即停止，并从本浏览器删除访客编号和待发送事件。',
      off: '本站当前版本未开启使用统计，不会发送任何使用事件。',
    },
    independence: {
      title: '独立声明',
      statement: '本站是独立项目，与 Apple 无关，也未获得 Apple 的认可或赞助。',
      trademark: 'Apple 和 Apple Music 是 Apple Inc. 在美国及其他国家和地区注册的商标。',
    },
  },
  'zh-TW': {
    lead: '你的聆聽資料只屬於你。以下清楚說明本站會做什麼，以及絕不會碰什麼。',
    device: {
      title: '本機處理',
      paragraphs: [
        '報告完全在你的瀏覽器內產生。',
        '連接 Apple Music 時，瀏覽器透過 MusicKit 直接向 Apple 讀取你的 Replay 榜單，不會經過我們的伺服器。',
        '匯入的播放紀錄 ZIP / CSV 檔案只在本機解壓縮與分析，絕不會上傳到任何伺服器。',
        '啟用封面查詢後，瀏覽器會將當年所有歌曲的公開歌曲 ID 直接傳給 Apple。只有在你選擇按歌名查找時，才會將缺少封面的歌名和藝人或專輯名傳給 Apple。兩種方式都不傳送播放次數或時間。',
      ],
    },
    never: {
      title: '絕不收集的內容',
      lead: '本站伺服器不會接收或儲存以下資訊。',
      items: ['Apple 帳號憑證', '歌曲、專輯或藝人名稱', '播放紀錄檔案的內容', '你輸入的任何文字', '螢幕錄影'],
    },
    storage: {
      title: '本機儲存與連線',
      paragraphs: [
        '為了省去每次重新登入，Apple Music 工作階段權杖會儲存在本瀏覽器的 localStorage 中，最長 30 天，一併儲存的還有你的語言偏好。',
        '為了在首頁顯示你的專輯，瀏覽器會隨工作階段儲存最多 48 張 Replay 封面的圖片網址和底色。',
        '中斷連線會立即清除已儲存的工作階段。在瀏覽器中清除本站資料即可刪除全部內容。',
      ],
    },
    analytics: {
      title: '匿名使用統計',
      lead: '為了解哪些頁面好用、哪裡出了問題，本站會將使用事件傳送到自己的端點，再轉交 PostHog。事件只與一個隨機編號關聯，包括：',
      items: [
        '本瀏覽器最多保留 30 天的隨機訪客編號、首次造訪來源和最近一次可辨識的來源類別',
        '本次造訪的來源類別、推廣標籤和短網址對應的管道',
        '粗略的聆聽類型、頁面版本及顯示過的操作提示與預覽',
        '前景停留時間、按鈕與分頁操作及其間隔',
        '粗略網格上的手勢軌跡',
        '控制項類型與位置、連線進度、儲存或分享操作及系統回傳結果',
        '網頁載入與互動效能、耗時、錯誤類型及本站程式碼位置',
        '語言、裝置類型、瀏覽器和作業系統',
        '根據網路推估的大致地區、城市和時區',
      ],
      optOut: '尚未送出的統計事件會暫存在目前分頁的 sessionStorage 中，只在 5 分鐘內重試。開啟全球隱私控制（GPC）或請勿追蹤（DNT）後，統計會立即停止，並從本瀏覽器刪除訪客編號和尚未送出的事件。',
      off: '本站目前的版本未開啟使用統計，不會傳送任何使用事件。',
    },
    independence: {
      title: '獨立聲明',
      statement: '本站為獨立專案，與 Apple 無關，亦未獲 Apple 認可或贊助。',
      trademark: 'Apple 和 Apple Music 是 Apple Inc. 在美國及其他國家和地區註冊的商標。',
    },
  },
  en: {
    lead: 'Your listening data stays with you. Here is exactly what this site does with it, and what it never touches.',
    device: {
      title: 'On-Device Processing',
      paragraphs: [
        'Your report is generated entirely inside your browser.',
        'When you connect Apple Music, your browser fetches your Replay charts directly from Apple through MusicKit. They never pass through our servers.',
        'Play history ZIP or CSV files you import are unpacked and analyzed on this device and are never uploaded to any server.',
        'With artwork lookup on, the browser sends public track IDs for the entire selected year directly to Apple. Only if you choose to search by title does Apple receive titles and artist or album names for songs without artwork. Neither lookup sends play counts or timestamps.',
      ],
    },
    never: {
      title: 'What We Never Collect',
      lead: 'Our servers never receive or store the following data.',
      items: [
        'Your Apple Account credentials',
        'Song, album or artist names',
        'The contents of your play history files',
        'Anything you type',
        'Screen recordings',
      ],
    },
    storage: {
      title: 'Local Storage & Connection',
      paragraphs: [
        'To spare you from signing in every time, your Apple Music session token is kept in this browser’s localStorage for up to 30 days, alongside your language preference.',
        'To show your albums on the home page, the browser saves image URLs and background colors for up to 48 Replay covers with your session.',
        'Disconnecting clears the stored session immediately. Clearing this site’s data in your browser removes everything.',
      ],
    },
    analytics: {
      title: 'Anonymous Usage Analytics',
      lead: 'To learn which pages work and where things break, this site sends usage events to its own endpoint, which forwards them to PostHog. Events are tied only to a random ID and include:',
      items: [
        'A random visitor ID, the first referral category and the latest known source, kept in this browser for up to 30 days',
        'The referral category, campaign tags and channel assigned to the short link used for this visit',
        'Your broad listener category and which page versions, tips and previews appeared',
        'Foreground time, button and tab actions, and the intervals between them',
        'Gesture paths on a coarse grid',
        'Control types and positions, connection progress, save and share actions and their system responses',
        'Page load and interaction performance, timings, error types and locations in our code',
        'Language, device type, browser and operating system',
        'Approximate region, city and time zone inferred from your network',
      ],
      optOut: 'This tab may temporarily store pending events in sessionStorage. Retries stop after 5 minutes. Turning on Global Privacy Control (GPC) or Do Not Track (DNT) stops analytics immediately and removes the visitor ID and pending events from this browser.',
      off: 'Usage analytics is off in this version of the site. No usage events are sent.',
    },
    independence: {
      title: 'Independence & Trademarks',
      statement: 'This is an independent project. It is not affiliated with, endorsed or sponsored by Apple.',
      trademark: 'Apple and Apple Music are trademarks of Apple Inc., registered in the U.S. and other countries.',
    },
  },
  ja: {
    lead: 'あなたの再生データはあなたのものです。このサイトが何をして、何に触れないかを具体的に説明します。',
    device: {
      title: '端末内での処理',
      paragraphs: [
        'レポートはすべてブラウザ内で作成されます。',
        'Apple Music に接続すると、ブラウザが MusicKit を通じて Apple から直接 Replay のランキングを取得します。当サイトのサーバーは経由しません。',
        '読み込んだ再生履歴の ZIP / CSV ファイルはこの端末内で展開・分析され、どのサーバーにもアップロードされません。',
        'カバーを取得する場合、ブラウザはその年のすべての曲の公開 ID を Apple に直接送信します。曲名検索を選択した場合のみ、カバーのない曲の曲名とアーティスト名またはアルバム名を Apple に送信します。再生回数や日時は送信しません。',
      ],
    },
    never: {
      title: '収集しない情報',
      lead: '当サイトのサーバーは次の情報を受信または保存しません。',
      items: ['Apple Account の認証情報', '曲名、アルバム名、アーティスト名', '再生履歴ファイルの内容', '入力したテキスト', '画面の録画'],
    },
    storage: {
      title: 'ローカル保存と接続',
      paragraphs: [
        '毎回サインインし直さなくて済むよう、Apple Music のセッショントークンを言語設定とともにこのブラウザの localStorage に最長 30 日間保存します。',
        'ホームにあなたのアルバムを表示するため、ブラウザは Replay のジャケット画像の URL と背景色を最大 48 枚分、セッションと一緒に保存します。',
        '接続を解除すると、保存したセッションはすぐに削除されます。ブラウザでこのサイトのデータを消去すると、すべて削除されます。',
      ],
    },
    analytics: {
      title: '匿名の利用統計',
      lead: 'どのページが役立ち、どこで問題が起きているかを把握するため、利用イベントを当サイトのエンドポイントに送り、そこから PostHog に転送します。イベントはランダムな ID にのみ関連付けられ、次の情報を含みます。',
      items: [
        'このブラウザに最長 30 日間保存するランダムな訪問者 ID と、初回および直近に判別できた流入元の分類',
        '今回の流入元の分類、キャンペーンタグ、短縮リンクに割り当てた配信先',
        '大まかなリスナーのタイプ、表示されたページの形式、操作ヒントやプレビューの表示状況',
        '前面での滞在時間、ボタンやタブの操作とその間隔',
        '粗いマス目で表したジェスチャーの軌跡',
        '操作したボタンなどの種類と位置、接続状況、保存・共有操作とシステムの応答',
        'ページの読み込みや操作の速度、所要時間、エラーの種類と当サイトのコード内の発生箇所',
        '言語、端末の種類、ブラウザ、OS',
        'ネットワークから推定したおおよその地域・都市・タイムゾーン',
      ],
      optOut: '送信待ちのイベントはこのタブの sessionStorage に一時保存されます。再送は 5 分以内に限ります。グローバル・プライバシー・コントロール（GPC）または Do Not Track（DNT）を有効にすると、集計はすぐに停止し、訪問者 ID と送信待ちのイベントもこのブラウザから削除されます。',
      off: '現在のバージョンでは利用統計を無効にしています。利用イベントは送信されません。',
    },
    independence: {
      title: '独立性と商標',
      statement: '当サイトは独立したプロジェクトで、Apple との提携や、Apple による承認・後援はありません。',
      trademark: 'Apple および Apple Music は、米国およびその他の国で登録された Apple Inc. の商標です。',
    },
  },
  ko: {
    lead: '청취 데이터는 당신의 것입니다. 이 사이트가 무엇을 하고 무엇을 절대 건드리지 않는지 정확히 알려드립니다.',
    device: {
      title: '기기 내 처리',
      paragraphs: [
        '리포트는 전적으로 브라우저 안에서 만들어집니다.',
        'Apple Music에 연결하면 브라우저가 MusicKit을 통해 Apple에서 Replay 차트를 직접 가져옵니다. 저희 서버를 거치지 않습니다.',
        '가져온 재생 기록 ZIP / CSV 파일은 이 기기에서 압축을 풀고 분석하며, 어떤 서버에도 업로드되지 않습니다.',
        '표지 조회 시 브라우저가 해당 연도 모든 곡의 공개 ID를 Apple에 직접 보냅니다. 제목으로 검색할 때만 표지가 없는 곡의 제목과 아티스트 또는 앨범 이름을 Apple에 보냅니다. 재생 횟수와 시간은 보내지 않습니다.',
      ],
    },
    never: {
      title: '절대 수집하지 않는 정보',
      lead: '이 사이트의 서버는 다음 정보를 받거나 저장하지 않습니다.',
      items: ['Apple 계정 로그인 정보', '곡, 앨범, 아티스트 이름', '재생 기록 파일의 내용', '입력한 텍스트', '화면 녹화'],
    },
    storage: {
      title: '로컬 저장과 연결',
      paragraphs: [
        '매번 다시 로그인하지 않도록 Apple Music 세션 토큰을 언어 설정과 함께 이 브라우저의 localStorage에 최대 30일간 보관합니다.',
        '홈 화면에 내 앨범을 표시하기 위해 브라우저는 Replay 앨범 표지의 이미지 URL과 배경색을 최대 48개까지 세션과 함께 저장합니다.',
        '연결을 해제하면 저장된 세션이 즉시 삭제됩니다. 브라우저에서 이 사이트의 데이터를 지우면 모든 정보가 삭제됩니다.',
      ],
    },
    analytics: {
      title: '익명 사용 통계',
      lead: '어떤 페이지가 잘 작동하고 어디서 문제가 생기는지 파악하기 위해 사용 이벤트를 이 사이트의 엔드포인트로 보내 PostHog로 전달합니다. 이벤트는 임의 ID에만 연결되며 다음 정보를 포함합니다.',
      items: [
        '이 브라우저에 최대 30일간 저장하는 임의 방문자 ID, 최초 유입 경로와 가장 최근에 확인된 유입 경로의 유형',
        '이번 방문의 유입 경로 유형, 캠페인 태그 및 단축 링크에 지정된 채널',
        '대략적인 청취 유형, 페이지 버전, 도움말과 미리보기 표시 여부',
        '화면에 머문 시간, 버튼과 탭 조작 및 조작 간격',
        '대략적인 격자로 표시한 제스처 경로',
        '조작한 항목의 종류와 위치, 연결 진행 상황, 저장 및 공유 동작과 시스템 응답',
        '페이지 로딩 및 상호작용 성능, 소요 시간, 오류 유형과 사이트 코드 내 발생 위치',
        '언어, 기기 유형, 브라우저, 운영체제',
        '네트워크로 추정한 대략적인 지역, 도시, 시간대',
      ],
      optOut: '이 탭의 sessionStorage에 전송 대기 중인 이벤트를 임시 저장하고 5분 이내에만 전송을 재시도합니다. GPC(글로벌 개인정보 보호 제어) 또는 DNT(추적 금지)를 켜면 통계 수집이 즉시 중단되고 이 브라우저에서 방문자 ID와 대기 중인 이벤트가 삭제됩니다.',
      off: '현재 버전에서는 사용 통계가 꺼져 있으며 사용 이벤트를 전송하지 않습니다.',
    },
    independence: {
      title: '독립성 및 상표',
      statement: '이 사이트는 독립 프로젝트이며 Apple과 제휴하거나 Apple의 승인 또는 후원을 받지 않았습니다.',
      trademark: 'Apple 및 Apple Music은 미국 및 기타 국가에 등록된 Apple Inc.의 상표입니다.',
    },
  },
  fr: {
    lead: 'Vos données d’écoute vous appartiennent. Voici précisément ce que ce site en fait, et ce qu’il ne touche jamais.',
    device: {
      title: 'Traitement sur l’appareil',
      paragraphs: [
        'Votre bilan est entièrement généré dans votre navigateur.',
        'Lorsque vous connectez Apple Music, votre navigateur récupère vos classements Replay directement auprès d’Apple via MusicKit. Ils ne transitent jamais par nos serveurs.',
        'Les fichiers ZIP ou CSV d’historique d’écoute que vous importez sont décompressés et analysés sur cet appareil, sans jamais être envoyés à un serveur.',
        'Pour les pochettes, le navigateur envoie les identifiants publics de tous les titres de l’année directement à Apple. Seule la recherche par titre, à votre demande, envoie le titre et le nom de l’artiste ou de l’album des morceaux sans pochette. Ni les horaires ni les nombres d’écoutes ne sont transmis.',
      ],
    },
    never: {
      title: 'Ce que nous ne collectons jamais',
      lead: 'Nos serveurs ne reçoivent ni ne conservent les données suivantes.',
      items: [
        'Les identifiants de votre compte Apple',
        'Les titres de morceaux et d’albums ou les noms d’artistes',
        'Le contenu de vos fichiers d’historique',
        'Le texte que vous saisissez',
        'Des enregistrements d’écran',
      ],
    },
    storage: {
      title: 'Stockage local et connexion',
      paragraphs: [
        'Pour vous éviter de vous reconnecter à chaque visite, votre jeton de session Apple Music est conservé jusqu’à 30 jours dans le localStorage de ce navigateur, avec votre préférence de langue.',
        'Pour afficher vos albums sur la page d’accueil, le navigateur conserve avec votre session les adresses des images et les couleurs de fond de 48 pochettes Replay au maximum.',
        'La déconnexion efface immédiatement la session enregistrée. Effacer les données de ce site dans votre navigateur supprime tout.',
      ],
    },
    analytics: {
      title: 'Statistiques d’utilisation anonymes',
      lead: 'Pour savoir quelles pages fonctionnent et où surviennent les problèmes, ce site envoie des événements d’utilisation à son propre point de collecte, qui les transmet à PostHog. Ils ne sont liés qu’à un identifiant aléatoire et comprennent :',
      items: [
        'Un identifiant aléatoire et les catégories de la première et de la dernière source connue, conservés dans ce navigateur jusqu’à 30 jours',
        'La catégorie de provenance de cette visite, les balises de campagne et le canal associé au lien court',
        'Votre profil d’écoute général, les versions des pages, les conseils et les aperçus affichés',
        'Le temps au premier plan, les actions sur les boutons et onglets, et leurs intervalles',
        'Le tracé des gestes sur une grille approximative',
        'Le type et la position des commandes, les étapes de connexion, les actions d’enregistrement ou de partage et les réponses du système',
        'Les performances de chargement et d’interaction, les durées, les types d’erreurs et leur emplacement dans notre code',
        'La langue, le type d’appareil, le navigateur et le système',
        'Une estimation de la région, de la ville et du fuseau horaire de votre réseau',
      ],
      optOut: 'Cet onglet peut stocker temporairement les événements en attente dans sessionStorage. Les tentatives d’envoi cessent au bout de 5 minutes. Activer Global Privacy Control (GPC) ou Do Not Track (DNT) arrête immédiatement les statistiques et supprime l’identifiant de visiteur et les événements en attente de ce navigateur.',
      off: 'Les statistiques d’utilisation sont désactivées dans cette version du site. Aucun événement n’est envoyé.',
    },
    independence: {
      title: 'Indépendance et marques',
      statement: 'Ce projet indépendant n’est ni affilié à Apple, ni approuvé ou parrainé par Apple.',
      trademark: 'Apple et Apple Music sont des marques d’Apple Inc., déposées aux États-Unis et dans d’autres pays.',
    },
  },
  es: {
    lead: 'Tus datos de escucha son tuyos. Aquí explicamos exactamente qué hace este sitio con ellos y qué nunca toca.',
    device: {
      title: 'Procesamiento en el dispositivo',
      paragraphs: [
        'Tu informe se genera por completo en tu navegador.',
        'Al conectar Apple Music, tu navegador obtiene tus listas de Replay directamente de Apple mediante MusicKit. Nunca pasan por nuestros servidores.',
        'Los archivos ZIP o CSV de historial que importas se descomprimen y analizan en este dispositivo y nunca se suben a ningún servidor.',
        'Al consultar las portadas, el navegador envía directamente a Apple los ID públicos de todas las canciones del año. Solo si eliges buscar por título se envían el título y el nombre del artista o álbum de los temas sin portada. No se envían fechas, horas ni recuentos de reproducción.',
      ],
    },
    never: {
      title: 'Lo que nunca recopilamos',
      lead: 'Nuestros servidores nunca reciben ni guardan los siguientes datos.',
      items: [
        'Las credenciales de tu cuenta de Apple',
        'Nombres de canciones, álbumes o artistas',
        'El contenido de tus archivos de historial',
        'El texto que escribes',
        'Grabaciones de pantalla',
      ],
    },
    storage: {
      title: 'Almacenamiento local y conexión',
      paragraphs: [
        'Para que no tengas que iniciar sesión cada vez, tu token de sesión de Apple Music se guarda hasta 30 días en el localStorage de este navegador, junto con tu preferencia de idioma.',
        'Para mostrar tus álbumes en la página de inicio, el navegador guarda con tu sesión las URL de las imágenes y los colores de fondo de hasta 48 portadas de Replay.',
        'Al desconectar, la sesión guardada se borra de inmediato. Si borras los datos de este sitio en tu navegador, se elimina todo.',
      ],
    },
    analytics: {
      title: 'Estadísticas de uso anónimas',
      lead: 'Para saber qué páginas funcionan y dónde fallan, este sitio envía eventos de uso a un punto de recogida propio, que los reenvía a PostHog. Solo se vinculan a un identificador aleatorio e incluyen:',
      items: [
        'Un identificador aleatorio y las categorías del primer origen de visita y del último origen conocido, guardados hasta 30 días en este navegador',
        'La categoría de origen de esta visita, las etiquetas de campaña y el canal asignado al enlace corto',
        'Tu tipo de oyente aproximado, las versiones de página, las sugerencias y las vistas previas que se mostraron',
        'El tiempo en primer plano, las acciones en botones y pestañas, y sus intervalos',
        'Los gestos en una cuadrícula aproximada',
        'El tipo y la posición de los controles, el progreso de la conexión, las acciones de guardar o compartir y la respuesta del sistema',
        'El rendimiento de carga e interacción, los tiempos, los tipos de error y su ubicación en nuestro código',
        'El idioma, el tipo de dispositivo, el navegador y el sistema operativo',
        'La región, ciudad y zona horaria aproximadas de tu red',
      ],
      optOut: 'Esta pestaña puede guardar temporalmente los eventos pendientes en sessionStorage. Los reintentos terminan a los 5 minutos. Si activas Global Privacy Control (GPC) o Do Not Track (DNT), las estadísticas se detienen de inmediato y el identificador de visitante y los eventos pendientes se borran de este navegador.',
      off: 'Las estadísticas de uso están desactivadas en esta versión del sitio. No se envía ningún evento.',
    },
    independence: {
      title: 'Independencia y marcas',
      statement: 'Este es un proyecto independiente, sin vínculo con Apple ni respaldo o patrocinio de Apple.',
      trademark: 'Apple y Apple Music son marcas comerciales de Apple Inc., registradas en EE. UU. y en otros países.',
    },
  },
};

export function privacySections(locale: Locale, measuring: boolean): PrivacySection[] {
  const { device, never, storage, analytics, independence } = privacyPolicy[locale];
  return [
    { id: 'device', title: device.title, paragraphs: device.paragraphs },
    { id: 'never', title: never.title, paragraphs: [never.lead], items: never.items },
    { id: 'storage', title: storage.title, paragraphs: storage.paragraphs },
    measuring
      ? { id: 'analytics', title: analytics.title, paragraphs: [analytics.lead], items: analytics.items, note: analytics.optOut }
      : { id: 'analytics', title: analytics.title, paragraphs: [analytics.off] },
    { id: 'independence', title: independence.title, paragraphs: [independence.statement], note: independence.trademark },
  ];
}
