import type { Lang } from './index'

const order: Lang[] = [
  'en', 'zh-CN', 'zh-TW', 'ja', 'ko', 'ru', 'id', 'ms', 'th',
  'es', 'pt', 'vi', 'ar', 'fr', 'de', 'tr', 'fil'
]

// One entry per locale, in the order above. Only loaded in the admin bundle.
const labels = {
  empty: 'No entries found.|暂无记录。|尚無紀錄。|記録はありません。|기록이 없습니다.|Записей нет.|Belum ada data.|Tiada rekod.|ไม่มีรายการ|No hay registros.|Nenhum registro.|Không có mục nào.|لا توجد سجلات.|Aucun résultat.|Keine Einträge.|Kayıt yok.|Walang tala.',
  all: 'All|全部|全部|すべて|전체|Все|Semua|Semua|ทั้งหมด|Todos|Todos|Tất cả|الكل|Tous|Alle|Tümü|Lahat',
  status: 'Status|状态|狀態|ステータス|상태|Статус|Status|Status|สถานะ|Estado|Estado|Trạng thái|الحالة|Statut|Status|Durum|Katayuan',
  saveDraft: 'Save draft|保存草稿|儲存草稿|下書きを保存|초안 저장|Сохранить черновик|Simpan draf|Simpan draf|บันทึกร่าง|Guardar borrador|Salvar rascunho|Lưu bản nháp|حفظ المسودة|Enregistrer le brouillon|Entwurf speichern|Taslağı kaydet|I-save ang draft',
  count: 'Quantity|数量|數量|枚数|수량|Количество|Jumlah|Bilangan|จำนวน|Cantidad|Quantidade|Số lượng|العدد|Quantité|Anzahl|Adet|Bilang',
  duplicate: 'Options must be unique.|选项不能重复。|選項不可重複。|選択肢が重複しています。|선택지 중복은 불가합니다.|Варианты не должны повторяться.|Pilihan tidak boleh sama.|Pilihan mesti berbeza.|ตัวเลือกต้องไม่ซ้ำกัน|Las opciones no pueden repetirse.|As opções não podem se repetir.|Không được lặp lựa chọn.|لا تكرر الخيارات.|Chaque option doit être unique.|Optionen dürfen sich nicht wiederholen.|Seçenekler farklı olmalıdır.|Dapat magkakaiba ang mga pagpipilian.',
  dashboard: 'Admin dashboard|管理中心|管理中心|管理画面|관리 대시보드|Панель управления|Panel admin|Panel pentadbir|แดชบอร์ดผู้ดูแล|Panel de administración|Painel de administração|Bảng quản trị|لوحة الإدارة|Administration|Verwaltung|Yönetim paneli|Panel ng admin',
  email: 'Email|邮箱|電子郵件|メールアドレス|이메일|Электронная почта|Email|E-mel|อีเมล|Correo electrónico|E-mail|Email|البريد الإلكتروني|E-mail|E-Mail|E-posta|Email',
  password: 'Password|密码|密碼|パスワード|비밀번호|Пароль|Kata sandi|Kata laluan|รหัสผ่าน|Contraseña|Senha|Mật khẩu|كلمة المرور|Mot de passe|Passwort|Parola|Password',
  signIn: 'Sign in|登录|登入|ログイン|로그인|Войти|Masuk|Log masuk|เข้าสู่ระบบ|Iniciar sesión|Entrar|Đăng nhập|تسجيل الدخول|Se connecter|Anmelden|Giriş yap|Mag-sign in',
  signOut: 'Sign out|退出登录|登出|ログアウト|로그아웃|Выйти|Keluar|Log keluar|ออกจากระบบ|Cerrar sesión|Sair|Đăng xuất|تسجيل الخروج|Se déconnecter|Abmelden|Çıkış yap|Mag-sign out',
  polls: 'Polls|投票|投票|投票|투표|Опросы|Jajak pendapat|Undian|โหวต|Votaciones|Votações|Biểu quyết|التصويتات|Sondages|Abstimmungen|Oylamalar|Mga botohan',
  inbox: 'Inbox|收件箱|收件匣|受信箱|받은 편지함|Входящие|Kotak masuk|Peti masuk|กล่องจดหมาย|Bandeja de entrada|Caixa de entrada|Hộp thư đến|الوارد|Boîte de réception|Posteingang|Gelen kutusu|Inbox',
  team: 'Administrators|管理员|管理員|管理者|관리자|Администраторы|Admin|Pentadbir|ผู้ดูแล|Administradores|Administradores|Quản trị viên|المشرفون|Administrateurs|Administratoren|Yöneticiler|Mga admin',
  history: 'Activity log|操作记录|操作記錄|操作履歴|활동 기록|Журнал действий|Riwayat aktivitas|Log aktiviti|ประวัติกิจกรรม|Historial|Histórico|Nhật ký|سجل النشاط|Journal d’activité|Aktivitätsprotokoll|İşlem geçmişi|Tala ng aktibidad',
  newPoll: 'Create poll|创建投票|建立投票|投票を作成|투표 만들기|Создать опрос|Buat jajak pendapat|Cipta undian|สร้างโหวต|Crear votación|Criar votação|Tạo biểu quyết|إنشاء تصويت|Créer un sondage|Abstimmung erstellen|Oylama oluştur|Gumawa ng botohan',
  newNotice: 'New announcement|新建公告|新增公告|お知らせを作成|새 공지|Новое объявление|Pengumuman baru|Pengumuman baharu|ประกาศใหม่|Nuevo anuncio|Novo anúncio|Thông báo mới|إعلان جديد|Nouvelle annonce|Neue Ankündigung|Yeni duyuru|Bagong anunsyo',
  edit: 'Edit|编辑|編輯|編集|편집|Изменить|Edit|Sunting|แก้ไข|Editar|Editar|Chỉnh sửa|تعديل|Modifier|Bearbeiten|Düzenle|I-edit',
  closePoll: 'End poll|结束投票|結束投票|投票を終了|투표 마감|Завершить опрос|Akhiri jajak pendapat|Tamatkan undian|ปิดโหวต|Finalizar votación|Encerrar votação|Kết thúc biểu quyết|إنهاء التصويت|Clore le sondage|Abstimmung beenden|Oylamayı bitir|Isara ang botohan',
  extend: 'Extend deadline|延长截止时间|延長截止時間|期限を延長|기한 연장|Продлить срок|Perpanjang tenggat|Lanjutkan tempoh|ขยายเวลา|Ampliar plazo|Prorrogar prazo|Gia hạn|تمديد الموعد|Prolonger le délai|Frist verlängern|Süreyi uzat|Palawigin ang oras',
  delete: 'Delete|删除|刪除|削除|삭제|Удалить|Hapus|Padam|ลบ|Eliminar|Excluir|Xóa|حذف|Supprimer|Löschen|Sil|Burahin',
  publish: 'Publish|发布|發布|公開|게시|Опубликовать|Terbitkan|Terbitkan|เผยแพร่|Publicar|Publicar|Đăng|نشر|Publier|Veröffentlichen|Yayınla|I-publish',
  save: 'Save|保存|儲存|保存|저장|Сохранить|Simpan|Simpan|บันทึก|Guardar|Salvar|Lưu|حفظ|Enregistrer|Speichern|Kaydet|I-save',
  saved: 'Saved|已保存|已儲存|保存しました|저장됨|Сохранено|Tersimpan|Disimpan|บันทึกแล้ว|Guardado|Salvo|Đã lưu|تم الحفظ|Enregistré|Gespeichert|Kaydedildi|Na-save',
  confirm: 'Are you sure?|确定继续吗？|確定繼續嗎？|よろしいですか？|계속하시겠어요?|Продолжить?|Anda yakin?|Anda pasti?|ยืนยันหรือไม่|¿Confirmas la operación?|Tem certeza?|Bạn chắc chứ?|هل أنت متأكد؟|Confirmer ?|Fortfahren?|Emin misiniz?|Sigurado ka ba?',
  search: 'Search|搜索|搜尋|検索|검색|Поиск|Cari|Cari|ค้นหา|Buscar|Buscar|Tìm kiếm|بحث|Rechercher|Suchen|Ara|Maghanap',
  original: 'Original language|原文语言|原文語言|原文の言語|원문 언어|Язык оригинала|Bahasa asli|Bahasa asal|ภาษาต้นฉบับ|Idioma original|Idioma original|Ngôn ngữ gốc|اللغة الأصلية|Langue d’origine|Originalsprache|Kaynak dil|Orihinal na wika',
  translation: 'Translation|翻译|翻譯|翻訳|번역|Перевод|Terjemahan|Terjemahan|คำแปล|Traducción|Tradução|Bản dịch|الترجمة|Traduction|Übersetzung|Çeviri|Pagsasalin',
  background: 'Background|背景说明|背景說明|背景|배경 설명|Описание|Latar belakang|Latar belakang|ความเป็นมา|Contexto|Contexto|Bối cảnh|الخلفية|Contexte|Hintergrund|Arka plan|Konteksto',
  option: 'Option|选项|選項|選択肢|선택지|Вариант|Pilihan|Pilihan|ตัวเลือก|Opción|Opção|Lựa chọn|خيار|Option|Option|Seçenek|Pagpipilian',
  maximum: 'Maximum choices|最多可选|最多可選|選択上限|최대 선택 수|Максимум вариантов|Batas pilihan|Had pilihan|จำนวนสูงสุด|Máximo de opciones|Máximo de opções|Số lựa chọn tối đa|أقصى عدد للخيارات|Nombre maximal de choix|Maximale Auswahl|Azami seçim|Pinakamaraming pagpipilian',
  changes: 'Allow vote changes|允许修改投票|允許修改投票|再投票を許可|투표 변경 허용|Разрешить менять голос|Izinkan perubahan suara|Benarkan perubahan undi|อนุญาตให้เปลี่ยนโหวต|Permitir cambios de voto|Permitir alterar o voto|Cho phép đổi phiếu|السماح بتعديل التصويت|Autoriser les modifications du vote|Stimmänderungen zulassen|Oy değişikliğine izin ver|Payagan ang pagbabago ng boto',
  visibility: 'Visibility|可见范围|可見範圍|公開範囲|공개 범위|Видимость|Visibilitas|Keterlihatan|การมองเห็น|Visibilidad|Visibilidade|Phạm vi hiển thị|نطاق العرض|Visibilité|Sichtbarkeit|Görünürlük|Sino ang makakakita',
  listed: 'Public|公开|公開|一般公開|전체 공개|Для всех|Publik|Umum|สาธารณะ|Público|Público|Công khai|عام|Public|Öffentlich|Herkes|Pampubliko',
  link: 'Anyone with the link|持有链接者|持有連結者|リンクを知っている人|링크 소유자|По ссылке|Siapa pun dengan tautan|Sesiapa dengan pautan|ผู้ที่มีลิงก์|Quien tenga el enlace|Quem tem o link|Ai có liên kết|من يملك الرابط|Toute personne ayant le lien|Jeder mit Link|Bağlantıya sahip olanlar|Sinumang may link',
  private: 'Admins only|仅管理员|僅管理員|管理者のみ|관리자만|Только администраторы|Hanya admin|Pentadbir sahaja|ผู้ดูแลเท่านั้น|Solo administradores|Somente administradores|Chỉ quản trị viên|المشرفون فقط|Administrateurs uniquement|Nur Administratoren|Yalnızca yöneticiler|Mga admin lang',
  live: 'Live|实时公开|即時公開|リアルタイム|실시간|Сразу|Langsung|Langsung|ทันที|En directo|Em tempo real|Trực tiếp|مباشرة|En direct|Live|Anlık|Live',
  after: 'After closing|结束后公开|結束後公開|終了後|종료 후|По завершении|Setelah selesai|Selepas tamat|เมื่อสิ้นสุด|Al finalizar|Após o fim|Sau khi kết thúc|بعد الإغلاق|À la clôture|Nach Ende|Bitişte|Pagkatapos isara',
  generate: 'Generate|生成|產生|生成|생성|Создать|Buat|Jana|สร้าง|Generar|Gerar|Tạo|إنشاء|Générer|Erstellen|Oluştur|Gumawa',
  codes: 'Voting codes|投票码|投票碼|投票コード|투표 코드|Коды голосования|Kode suara|Kod undian|รหัสโหวต|Códigos de voto|Códigos de votação|Mã biểu quyết|رموز التصويت|Codes de vote|Abstimmungscodes|Oy kodları|Mga code sa pagboto',
  once: 'Download now. Codes are shown only once.|请立即下载，投票码只显示一次。|請立即下載，投票碼只顯示一次。|コードは一度しか表示されません。今すぐ保存してください。|코드는 한 번만 표시됩니다. 지금 다운로드하세요.|Скачайте коды сейчас. Они показываются лишь один раз.|Unduh sekarang. Kode hanya ditampilkan sekali.|Muat turun sekarang. Kod hanya dipaparkan sekali.|ดาวน์โหลดทันที รหัสจะแสดงเพียงครั้งเดียว|Descárgalos ahora. Solo se muestran una vez.|Baixe agora. Os códigos só aparecem uma vez.|Tải xuống ngay. Mã chỉ hiện một lần.|نزّل الرموز الآن فهي تظهر مرة واحدة فقط.|Téléchargez les codes maintenant. Ils ne s’affichent qu’une fois.|Jetzt herunterladen. Codes werden nur einmal angezeigt.|Hemen indirin. Kodlar yalnızca bir kez gösterilir.|I-download na. Minsan lang ipapakita ang mga code.',
  download: 'Download CSV|下载 CSV|下載 CSV|CSV をダウンロード|CSV 다운로드|Скачать CSV|Unduh CSV|Muat turun CSV|ดาวน์โหลด CSV|Descargar CSV|Baixar CSV|Tải CSV|تنزيل CSV|Télécharger le CSV|CSV herunterladen|CSV indir|I-download ang CSV',
  unread: 'Unread|未读|未讀|未読|읽지 않음|Не прочитано|Belum dibaca|Belum dibaca|ยังไม่อ่าน|Sin leer|Não lida|Chưa đọc|غير مقروءة|Non lu|Ungelesen|Okunmadı|Hindi pa nabasa',
  review: 'Under review|审核中|審核中|確認中|검토 중|На рассмотрении|Ditinjau|Dalam semakan|กำลังตรวจสอบ|En revisión|Em análise|Đang xem xét|قيد المراجعة|À l’étude|In Prüfung|İncelemede|Sinusuri',
  progress: 'In progress|处理中|處理中|対応中|처리 중|В работе|Diproses|Dalam proses|กำลังดำเนินการ|En proceso|Em andamento|Đang xử lý|قيد التنفيذ|En cours|In Bearbeitung|İşleniyor|Isinasagawa',
  resolved: 'Resolved|已解决|已解決|解決済み|해결됨|Решено|Selesai|Selesai|แก้ไขแล้ว|Resuelto|Resolvido|Đã giải quyết|تم الحل|Résolu|Gelöst|Çözüldü|Nalutas',
  archived: 'Archived|已归档|已封存|保管済み|보관됨|В архиве|Diarsipkan|Diarkibkan|เก็บถาวรแล้ว|Archivado|Arquivado|Đã lưu trữ|مؤرشفة|Archivé|Archiviert|Arşivlendi|Naka-archive',
  notes: 'Internal notes|内部备注|內部備註|内部メモ|내부 메모|Служебные заметки|Catatan internal|Nota dalaman|บันทึกภายใน|Notas internas|Notas internas|Ghi chú nội bộ|ملاحظات داخلية|Notes internes|Interne Notizen|Dahili notlar|Panloob na tala',
  reply: 'Public response|公开回应|公開回應|公開回答|공개 답변|Публичный ответ|Tanggapan publik|Respons awam|คำตอบสาธารณะ|Respuesta pública|Resposta pública|Phản hồi công khai|رد عام|Réponse publique|Öffentliche Antwort|Herkese açık yanıt|Pampublikong sagot',
  privacy: 'This will be a public announcement. Leave out names and identifying details.|回应将作为公开公告发布。请勿包含姓名或任何身份信息。|回應將作為公開公告發布。請勿包含姓名或任何身分資訊。|公開のお知らせになります。名前や個人を特定できる情報は除いてください。|공개 공지로 게시됩니다. 이름이나 개인 식별 정보를 빼세요.|Ответ будет опубликован как объявление. Уберите имена и личные данные.|Ini menjadi pengumuman publik. Jangan sertakan nama atau identitas.|Ini pengumuman awam. Jangan sertakan nama atau butiran peribadi.|คำตอบนี้จะเป็นประกาศสาธารณะ ห้ามใส่ชื่อหรือข้อมูลระบุตัวตน|Será un anuncio público. Omite nombres y datos personales.|Será um anúncio público. Omita nomes e dados pessoais.|Đây sẽ là thông báo công khai. Hãy bỏ tên và chi tiết nhận dạng.|سينشر الرد كإعلان عام. احذف الأسماء وأي معلومات تعريفية.|Cette réponse sera publique. Retirez les noms et détails identifiants.|Dies wird öffentlich. Namen und persönliche Angaben weglassen.|Bu duyuru herkese açıktır. Ad ve kimlik bilgisi eklemeyin.|Magiging pampubliko ito. Huwag isama ang pangalan o impormasyong magpapakilala.',
  grant: 'Grant R4 access|授予 R4 权限|授予 R4 權限|R4 権限を付与|R4 권한 부여|Назначить R4|Berikan akses R4|Beri akses R4|มอบสิทธิ์ R4|Otorgar acceso R4|Conceder acesso R4|Cấp quyền R4|منح صلاحية R4|Accorder l’accès R4|R4-Zugriff gewähren|R4 yetkisi ver|Bigyan ng R4 access',
  revoke: 'Revoke access|撤销权限|撤銷權限|権限を取り消す|권한 취소|Отозвать доступ|Cabut akses|Tarik akses|เพิกถอนสิทธิ์|Revocar acceso|Revogar acesso|Thu hồi quyền|إلغاء الصلاحية|Retirer l’accès|Zugriff entziehen|Yetkiyi kaldır|Bawiin ang access',
  account: 'Use an existing Supabase Auth account.|请使用已创建的 Supabase Auth 账号。|請使用已建立的 Supabase Auth 帳號。|既存の Supabase Auth アカウントを使用してください。|기존 Supabase Auth 계정을 사용하세요.|Используйте существующий аккаунт Supabase Auth.|Gunakan akun Supabase Auth yang sudah ada.|Gunakan akaun Supabase Auth sedia ada.|ใช้บัญชี Supabase Auth ที่มีอยู่|Usa una cuenta existente de Supabase Auth.|Use uma conta existente do Supabase Auth.|Dùng tài khoản Supabase Auth hiện có.|استخدم حسابًا موجودًا على Supabase Auth.|Utilisez un compte Supabase Auth existant.|Bestehendes Supabase-Auth-Konto verwenden.|Mevcut bir Supabase Auth hesabı kullanın.|Gumamit ng kasalukuyang Supabase Auth account.',
}

export function adminCopy(lang: Lang) {
  const index = order.indexOf(lang)
  return Object.fromEntries(
    Object.entries(labels).map(([key, row]) => [key, row.split('|')[index]])
  ) as Record<keyof typeof labels, string>
}
