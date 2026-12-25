import { APP_TITLE } from '../season';
import type { Locale } from './messages';

export interface HistoryReminderCopy {
  action: string;
  guidance: (when: string) => string;
  failed: string;
  eventTitle: string;
  checkApple: string;
  returnToReplay: string;
}

export const historyReminder: Record<Locale, HistoryReminderCopy> = {
  zh: {
    action: '已申请？7 天后提醒我',
    guidance: when => `在浏览器中保存并打开日历文件，把日程添加到日历，并确认提醒已开启。添加后，日历会在 ${when} 提醒你。没看到文件？换用 Safari 或 Chrome 再试。`,
    failed: '没能生成日历文件，请换用 Safari 或 Chrome 再试。',
    eventTitle: '查看 Apple 数据副本进度',
    checkApple: '打开 Apple 的数据与隐私页面，查看数据副本是否可以下载：',
    returnToReplay: `拿到含 Apple Music 播放记录的 ZIP 后，回到 ${APP_TITLE} 导入：`,
  },
  'zh-TW': {
    action: '已申請？7 天後提醒我',
    guidance: when => `在瀏覽器中儲存並打開行事曆檔案，把行程加入行事曆，並確認提示已開啟。加入後，行事曆會在 ${when} 提醒你。沒看到檔案？改用 Safari 或 Chrome 再試。`,
    failed: '無法產生行事曆檔案，請改用 Safari 或 Chrome 再試。',
    eventTitle: '查看 Apple 資料拷貝進度',
    checkApple: '打開 Apple 的資料與隱私權頁面，查看資料拷貝是否可以下載：',
    returnToReplay: `拿到含 Apple Music 播放紀錄的 ZIP 後，回到 ${APP_TITLE} 匯入：`,
  },
  en: {
    action: 'Already requested? Remind me in 7 days',
    guidance: when => `Save the calendar file in your browser, open it, add the event and check that its alert is on. Once added, your calendar will remind you on ${when}. No file? Try Safari or Chrome.`,
    failed: 'The calendar file could not be created. Try Safari or Chrome.',
    eventTitle: 'Check your Apple data request',
    checkApple: 'See whether Apple has made your data copy available to download:',
    returnToReplay: `Once you have the ZIP with your Apple Music history, import it at ${APP_TITLE}:`,
  },
  ja: {
    action: 'リクエスト済み？7日後にリマインド',
    guidance: when => `ブラウザでカレンダーファイルを保存して開き、予定を追加して、通知がオンになっているか確認してください。追加すると、${when} にカレンダーがお知らせします。ファイルが見当たらない場合は、Safari か Chrome でお試しください。`,
    failed: 'カレンダーファイルを作成できませんでした。Safari か Chrome でお試しください。',
    eventTitle: 'Apple のデータのコピーを確認',
    checkApple: 'Apple の「データとプライバシー」で、データのコピーをダウンロードできるか確認します：',
    returnToReplay: `Apple Music の再生履歴が入った ZIP を受け取ったら、${APP_TITLE} で読み込みます：`,
  },
  ko: {
    action: '요청하셨나요? 7일 후 알림 받기',
    guidance: when => `브라우저에서 캘린더 파일을 저장해 연 다음, 일정을 추가하고 알림이 켜져 있는지 확인하세요. 추가하면 ${when}에 캘린더가 알려 줍니다. 파일이 보이지 않으면 Safari나 Chrome에서 다시 시도하세요.`,
    failed: '캘린더 파일을 만들지 못했습니다. Safari나 Chrome에서 다시 시도하세요.',
    eventTitle: 'Apple 데이터 사본 확인하기',
    checkApple: 'Apple의 데이터 및 개인정보 보호 페이지에서 데이터 사본을 다운로드할 수 있는지 확인하세요:',
    returnToReplay: `Apple Music 재생 기록이 담긴 ZIP을 받으면 ${APP_TITLE}에서 가져오세요:`,
  },
  fr: {
    action: 'Demande envoyée ? Rappel dans 7 jours',
    guidance: when => `Enregistrez le fichier de calendrier dans votre navigateur, ouvrez-le, ajoutez l’événement et vérifiez que l’alerte est activée. Une fois l’événement ajouté, votre calendrier vous préviendra le ${when}. Aucun fichier ? Essayez Safari ou Chrome.`,
    failed: 'Impossible de créer le fichier de calendrier. Essayez Safari ou Chrome.',
    eventTitle: 'Vérifier ma demande de données Apple',
    checkApple: 'Vérifiez si Apple propose la copie de vos données au téléchargement :',
    returnToReplay: `Une fois le ZIP de votre historique Apple Music reçu, importez-le sur ${APP_TITLE} :`,
  },
  es: {
    action: '¿Ya enviaste la solicitud? Avísame en 7 días',
    guidance: when => `Guarda el archivo de calendario en tu navegador, ábrelo, añade el evento y comprueba que la alerta esté activada. Una vez añadido, tu calendario te avisará el ${when}. ¿No ves el archivo? Prueba con Safari o Chrome.`,
    failed: 'No se pudo crear el archivo de calendario. Prueba con Safari o Chrome.',
    eventTitle: 'Revisar mi solicitud de datos a Apple',
    checkApple: 'Comprueba si Apple ya permite descargar la copia de tus datos:',
    returnToReplay: `Cuando tengas el ZIP con tu historial de Apple Music, impórtalo en ${APP_TITLE}:`,
  },
};
