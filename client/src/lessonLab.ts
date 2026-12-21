import { chainLessons, frontierLessonClient, isSessionLessonOpen, pendingHomeworkLesson, type Bootstrap, type Unit } from "./shared";

/* Lesson-bound 3D lab + live simulation catalog (Mai, 2026-12-11).
   The old lab always opened the same three fixed models and the old
   simulation always ran the same network journey, whatever lesson the
   student was actually in. This catalog binds BOTH to the student's
   real current lesson: every curriculum unit has its own model, every
   lesson/part inside the unit focuses the node that part teaches, and
   the simulation stages/controls belong to that same lesson. Future
   lessons stay locked under the strict mastery chain — see
   accessibleLesson / lessonAccessible below, which mirror the
   dashboard's visible-frontier + next-lesson-lock rules exactly, so
   the lab can never reveal a lesson whose explanation is still locked
   (homework unsubmitted, Mastery Gate pending, or session time not
   yet come).

   Component definitions (Mai, 2026-12-11): every node's desc/descEn
   — the definition shown under the model when the student taps a
   component in the 3D lab — is a fuller explanation of at least
   two lines: the book definition plus how it works / an example /
   why it matters, in Arabic and in English, for all 118 components
   across all 20 unit models. Keep new nodes at that length, not
   one line. (The live simulation is a separate process simulation
   since 2026-12-14; it reuses this catalog's stages/controls for
   the current lesson but never renders the 3D model.) */

export type LabShape =
  | "data" | "media" | "process" | "shield" | "person" | "document" | "lock"
  | "city" | "phone" | "channel" | "wave" | "bits" | "byte" | "cpu" | "ram"
  | "storage" | "screen" | "keyboard" | "router" | "server" | "dns"
  | "database" | "chart" | "queue" | "code" | "loop" | "ai" | "prompt"
  | "check" | "web" | "layout" | "api" | "sample" | "regression" | "orb";

export interface LabNode {
  key: string;
  shape: LabShape;
  label: string;
  labelEn: string;
  desc: string;
  descEn: string;
  color: number;
}

export interface LabStage {
  icon: string;
  label: string;
  labelEn: string;
  action: string;
  actionEn: string;
}

export interface LabControl {
  key: string;
  label: string;
  labelEn: string;
  effect: "warn" | "fail";
  failStep?: number;
  offNote: string;
  offNoteEn: string;
}

export interface LabModel {
  key: string;
  title: string;
  titleEn: string;
  subtitle: string;
  subtitleEn: string;
  layout: "pipeline" | "arc" | "hub" | "layers" | "neural";
  nodes: LabNode[];
  /** Node key each lesson/part of the unit focuses, in lesson order. */
  focusByLesson: string[];
  stages: LabStage[];
  controls: [LabControl, LabControl];
  done: string;
  doneEn: string;
}

const GOLD = 0xd9a441;
const SKY = 0x38bdf8;
const TEAL = 0x2dd4bf;
const EMERALD = 0x34d399;
const ROYAL = 0x4f7cff;
const VIOLET = 0xa78bfa;
const CORAL = 0xfb7185;
const AMBER = 0xf59e0b;

function n(
  key: string, shape: LabShape, label: string, labelEn: string,
  desc: string, descEn: string, color: number,
): LabNode {
  return { key, shape, label, labelEn, desc, descEn, color };
}

function stage(icon: string, label: string, labelEn: string, action: string, actionEn: string): LabStage {
  return { icon, label, labelEn, action, actionEn };
}

function warn(key: string, label: string, labelEn: string, offNote: string, offNoteEn: string): LabControl {
  return { key, label, labelEn, effect: "warn", offNote, offNoteEn };
}

function fail(key: string, label: string, labelEn: string, offNote: string, offNoteEn: string, failStep = 3): LabControl {
  return { key, label, labelEn, effect: "fail", failStep, offNote, offNoteEn };
}

const MODELS: Record<string, LabModel> = {
  "1:1": {
    key: "information",
    title: "من البيانات إلى المعرفة",
    titleEn: "From Data to Knowledge",
    subtitle: "شوف البيانات الخام وهي بتتعالج وتتحول لمعلومة، وبعدين لقرار",
    subtitleEn: "Watch raw data become information, then a decision",
    layout: "pipeline",
    nodes: [
      n("data", "data", "البيانات الخام", "Raw data", "حقائق وأرقام لسه من غير سياق ولا معنى واضح لوحدها. زي درجات حرارة أو أسماء أو أرقام مبيعات متسجلة لوحدها: تشوف الرقم بس ما تعرفش هو بتاع إيه ولا معناه إيه، لحد ما يتحط في سياق ويتعالج ويتقارن بغيره.", "Facts and numbers with no context or clear meaning yet. Think of temperatures, names or sales figures recorded on their own: you see the number but not what it belongs to or means, until it is put in context, processed and compared.", SKY),
      n("media", "media", "الوسائط", "Media", "النص والصورة والصوت والفيديو هي القوالب اللي المعلومة بتتنقل بيها. كل وسيط له قوته: النص دقيق، والصورة بتوصل بسرعة، والصوت والفيديو بيشرحوا الحركة والمشاعر. اختيار الوسيط الصح بيخلي المعلومة أوضح وأسهل في الفهم والتذكر.", "Text, image, audio and video are the forms information travels in. Each medium has its strength: text is precise, images land fast, and audio and video show movement and feeling. Choosing the right medium makes information clearer and easier to remember.", VIOLET),
      n("process", "process", "المعالجة والتنظيم", "Processing", "بنرتّب البيانات ونقارنها ونلخّصها عشان يظهر معناها. المعالجة ممكن تكون ترتيبًا أو تصنيفًا أو حساب متوسط أو مقارنة بين قيم، وهي الخطوة اللي بتحوّل الكومة المبعثرة لصورة مفهومة. من غيرها تفضل البيانات أرقامًا صامتة لا تحكي شيئًا.", "We sort, compare and summarize data so its meaning appears. Processing can mean sorting, classifying, averaging or comparing values — the step that turns a scattered pile into an understandable picture. Without it, data stays silent numbers that say nothing.", GOLD),
      n("information", "document", "المعلومات", "Information", "بيانات اتعالجت وبقى ليها معنى وقيمة نقدر نفهمها. يعني بعد ما عالجنا البيانات بقينا عارفين إيه اللي حصل وليه يهمنا، زي ما نعرف إن متوسط درجات الفصل ارتفع هذا الشهر. المعلومة الجيدة دقيقة وحديثة ومناسبة للموضوع اللي بنتكلم عنه.", "Processed data that now has meaning and value. After processing, we know what happened and why it matters — for example, that the class average rose this month. Good information is accurate, up to date and relevant to the topic at hand.", EMERALD),
      n("knowledge", "check", "المعرفة والقرار", "Knowledge & decision", "لما نستخدم المعلومة في حل مشكلة أو اتخاذ قرار تبقى معرفة. المعرفة بتظهر لما المعلومة تتحول لفعل: تختار، تحل، أو تتنبأ بما سيحدث. وهي بتتراكم مع الخبرة، فكل مرة تستخدم فيها معلومة صح بتقوّي حكمك في المرة اللي بعدها.", "Using information to solve a problem or decide makes it knowledge. Knowledge appears when information becomes action: you choose, solve or predict what comes next. It also builds with experience, so every correct use sharpens your judgment for the next time.", TEAL),
      n("ethics", "shield", "أخلاقيات المعلومات", "Information ethics", "نتعامل مع المعلومات والهاتف ووسائل التواصل بمسؤولية ومن غير ما نؤذي غيرنا. يعني ما ننشرش صورة أو خبرًا من غير ما نتأكد، وما نستخدمش الهاتف لإزعاج غيرنا أو التنمر عليهم. الأخلاقيات هنا بتحميك وبتحمي الناس اللي حواليك في نفس الوقت.", "Use information, phones and social media responsibly, without harming others. That means not posting a photo or news item before checking it, and never using a phone to annoy or bully others. These ethics protect you and the people around you at the same time.", CORAL),
    ],
    focusByLesson: ["information", "ethics"],
    stages: [
      stage("🧾", "بيانات خام", "Raw data", "بنبدأ ببيانات خام: أرقام وحقائق لسه مش بتحكي قصة.", "We start with raw data: numbers and facts that tell no story yet."),
      stage("⚙️", "معالجة وتنظيم", "Processing", "بنرتّب البيانات ونقارنها ونحسب منها ملخصات واضحة.", "We sort and compare the data and compute clear summaries."),
      stage("💡", "معلومة مفهومة", "Clear information", "المعالجة طلّعت معلومة ليها معنى نقدر نفهمه ونشرحه.", "Processing produced information with a meaning we can explain."),
      stage("🎯", "قرار ومعرفة", "Decision", "بنستخدم المعلومة في قرار حقيقي، فتتحول لمعرفة.", "We use the information in a real decision, so it becomes knowledge."),
    ],
    controls: [
      warn("organize", "تنظيم البيانات", "Organize the data", "من غير تنظيم، البيانات فضلت مبعثرة والمعنى ضعيف.", "Without organizing, the data stayed scattered and the meaning weak."),
      fail("source", "مصدر موثوق", "Trusted source", "المصدر مش موثوق، فالمعلومة اللي طلعت لا يصح نبني عليها قرار.", "The source is not trusted, so no decision can rest on this information."),
    ],
    done: "وصلنا من بيانات خام لمعلومة، وبعدين لقرار — دي رحلة المعرفة.",
    doneEn: "We travelled from raw data to information to a decision — the journey of knowledge.",
  },
  "1:2": {
    key: "rights",
    title: "خزنة الحقوق والخصوصية",
    titleEn: "The Rights & Privacy Vault",
    subtitle: "بياناتك وصورتك وإنتاجك الفكري حقوق محمية، والمشاركة ليها بوابة إذن",
    subtitleEn: "Your data, photo and creative work are protected rights",
    layout: "hub",
    nodes: [
      n("person", "person", "صاحب الحق", "The rights owner", "كل شخص له حق في بياناته وصورته وإنتاجه الفكري. صاحب الحق هو اللي يقرر مين يشوف بياناته أو يستخدم صورته أو عمله، وأي استخدام من غير إذنه يعتبر تعديًا على حقه. عشان كده الإذن هو أول خطوة قبل أي مشاركة.", "Every person owns rights in their data, photo and creative work. The owner decides who may see their data or use their photo or work, and any use without permission violates that right. That is why permission is always the first step before sharing.", GOLD),
      n("personal", "lock", "البيانات الشخصية", "Personal data", "أي معلومة تحدد هوية شخص، وحمايتها حق أساسي. زي الاسم ورقم الهاتف والعنوان والصورة والموقع، ولو وقعت في إيد غلط ممكن تُستخدم في انتحال الشخصية أو الإزعاج. حمايتها تبدأ بأنك ما تشاركهاش إلا مع جهات موثوقة ولسبب واضح.", "Any information identifying a person; protecting it is a basic right. Examples are your name, phone number, address, photo and location; in the wrong hands they can be used for impersonation or harassment. Protect them by sharing only with trusted parties, for a clear reason.", SKY),
      n("photo", "media", "حق الصورة", "Right to one's image", "لا يجوز نشر صورة شخص من غير إذنه. حتى لو الصورة اتاخدت في مكان عام أو كنت موجودًا في صورة جماعية، نشرها على الإنترنت محتاج موافقة صاحبها. احترام حق الصورة جزء أساسي من احترام خصوصية الناس وكرامتهم.", "A person's photo must not be published without permission. Even if the photo was taken in a public place, or you appear in a group picture, posting it online needs the person's consent. Respecting image rights is a core part of respecting privacy and dignity.", VIOLET),
      n("copyright", "document", "الملكية الفكرية", "Intellectual property", "حق المؤلف والمبدع في نصوصه وصوره وبرامجه. الكتاب والمقال والصورة والبرنامج والأغنية كلها أعمال لها صاحب، ونسخها أو نسبتها لنفسك من غير إذن سرقة فكرية. الاستخدام المشروع يكون بالإذن أو بذكر المصدر حسب ما يسمح به القانون.", "The creator's right in their texts, images and programs. A book, article, image, program or song all have a creator, and copying them or claiming them as yours without permission is intellectual theft. Lawful use means permission, or citing the source as the law allows.", EMERALD),
      n("sharing", "channel", "بوابة المشاركة", "Sharing gate", "قبل ما نشارك أو نكشف معلومة، نسأل: مسموح؟ وبإذن مين؟ البوابة دي بتسأل ثلاثة أسئلة: المعلومة دي بتاعة مين؟ وهل صاحبها موافق؟ وهل نشرها ممكن يضر حد؟ لو إجابة أي سؤال مش واضحة، الأصح إنك ما تشاركش لحد ما تتأكد.", "Before sharing or disclosing, ask: is it allowed, and with whose permission? This gate asks three questions: whose information is it, has the owner agreed, and could publishing it harm anyone? If any answer is unclear, the right move is not to share until you are sure.", TEAL),
      n("law", "shield", "الحماية القانونية", "Legal protection", "القوانين تحمي الخصوصية والملكية وتمنع الانتهاك. القانون بيحدد إيه المسموح وإيه الممنوع، وبيعاقب من ينتهك الخصوصية أو يسرق عمل غيره. معرفتك بحقوقك بتخليك تحمي نفسك وتطالب بيها لو حد تعدّى عليها.", "Laws protect privacy and ownership and prevent violations. The law defines what is allowed and what is forbidden, and punishes whoever violates privacy or steals another's work. Knowing your rights lets you protect yourself and claim them if someone crosses the line.", CORAL),
    ],
    focusByLesson: ["personal", "copyright", "sharing"],
    stages: [
      stage("🧑", "بيانات وصورة", "Data & photo", "عندنا بيانات شخصية وصورة لصاحب الحق.", "We hold personal data and a photo belonging to their owner."),
      stage("✋", "طلب الإذن", "Ask permission", "قبل أي نشر أو مشاركة، بنطلب إذن صاحب الحق.", "Before any publishing or sharing, we ask the owner's permission."),
      stage("🛡️", "فحص الحقوق", "Rights check", "بنتأكد إن الاستخدام مشروع ومش بينتهك خصوصية أو ملكية.", "We check the use is lawful and violates no privacy or ownership."),
      stage("🤝", "مشاركة مسؤولة", "Responsible sharing", "المشاركة تمت بمسؤولية وباحترام حقوق صاحبها.", "Sharing happened responsibly, respecting the owner's rights."),
    ],
    controls: [
      warn("permission", "إذن صاحب الحق", "Owner's permission", "اتنشرت من غير إذن — ده انتهاك لحق الصورة والخصوصية حتى لو النية كويسة.", "Published without permission — that violates image and privacy rights."),
      fail("privacy", "إعدادات الخصوصية", "Privacy settings", "إعدادات الخصوصية مفتوحة، فالبيانات اتكشفت لناس مش مفروض يشوفوها.", "Privacy settings were open, so the data was exposed to the wrong people."),
    ],
    done: "المشاركة عدّت من بوابة الإذن والحقوق بأمان.",
    doneEn: "The sharing passed safely through the permission and rights gate.",
  },
  "1:3": {
    key: "security",
    title: "قلعة أمن المعلومات",
    titleEn: "The Information Security Fortress",
    subtitle: "التهديد برّه، والمصادقة والتشفير وTLS بيحموا الطريق للخادم",
    subtitleEn: "Threats outside; authentication, encryption and TLS guard the way",
    layout: "layers",
    nodes: [
      n("threat", "orb", "التهديدات", "Threats", "فيروسات وتصيد وهندسة اجتماعية بتحاول توصل لبياناتك. الفيروس بيبوّظ أو يسرق، ورسالة التصيد بتقلد جهة موثوقة عشان تسرق كلمة مرورك، والهندسة الاجتماعية بتخدعك بالكلام نفسه. معرفة شكل التهديد هي أول خطوة عشان ما تقعش فيه.", "Viruses, phishing and social engineering try to reach your data. A virus damages or steals, a phishing message imitates a trusted party to steal your password, and social engineering tricks you with words alone. Recognizing the threat's shape is the first step to avoiding it.", CORAL),
      n("password", "lock", "كلمة المرور القوية", "Strong password", "طويلة ومتنوعة ومش سهلة التخمين. كلمة المرور القوية طويلة وفيها حروف وأرقام ورموز، ومش اسمك ولا تاريخ ميلادك، ولكل حساب كلمة مختلفة. كل ما طالت وتنوعت، صعُب على المهاجم تخمينها أو كسرها بالمحاولات المتكررة.", "Long, varied and hard to guess. A strong password is long, mixes letters, numbers and symbols, is not your name or birth date, and differs for every account. The longer and more varied it is, the harder it is to guess or crack.", AMBER),
      n("auth", "person", "المصادقة", "Authentication", "إثبات إنك صاحب الحساب فعلًا، ويفضل بعاملين. المصادقة بتجاوب على سؤال: إنت فعلًا صاحب الحساب؟ وبتكون بحاجة تعرفها زي كلمة المرور، وحاجة معاك زي رمز يوصلك على الهاتف. العاملان معًا بيقفلوا الباب حتى لو كلمة المرور اتسربت.", "Proving you are really the account owner, ideally with two factors. Authentication answers one question: are you really the account owner? It uses something you know, like a password, plus something you have, like a code sent to your phone — together they hold even if the password leaks.", SKY),
      n("encryption", "shield", "التشفير", "Encryption", "يحوّل النص المقروء لصيغة غير مفهومة لا تُفك إلا بمفتاح. التشفير بيبدّل شكل البيانات بقواعد رياضية ومفتاح، فاللي يعترضها في الطريق يشوف رموزًا بلا معنى. صاحب المفتاح الصح بس هو اللي يقدر يرجّعها لنصها الأصلي ويقراها.", "Turns readable text into a form only a key can unlock. Encryption transforms data with mathematical rules and a key, so anyone intercepting it on the way sees meaningless symbols. Only the holder of the right key can turn it back into readable text.", GOLD),
      n("tls", "channel", "قناة TLS المؤمّنة", "Secure TLS channel", "بروتوكول SSL/TLS بيؤمّن الاتصال بين المتصفح والخادم، وعلامته https والقفل. لما تشوف https والقفل جنب عنوان الموقع، معناها إن الاتصال مشفر وإن الموقع أثبت هويته بشهادة رقمية. عشان كده ما تدخلش كلمة مرورك أو بياناتك البنكية في موقع من غير القفل ده.", "SSL/TLS secures browser-to-server traffic; its sign is https and the lock. When you see https and the lock beside a site's address, the connection is encrypted and the site proved its identity with a digital certificate. Never enter passwords or bank details on a site without that lock.", TEAL),
      n("server", "server", "الخادم والخدمة", "Server & service", "الخدمة اللي بنوصلها بعد ما الهوية والسرية يتأكدوا. الخادم بيستقبل طلبك بعد التحقق من هويتك وتأمين الطريق، وبيرد عليك بالصفحة أو الخدمة المطلوبة. أمن المعلومات بيحمي الرحلة دي كلها: السرية والسلامة والإتاحة معًا.", "The service we reach once identity and secrecy are assured. The server receives your request after your identity is verified and the path secured, then replies with the page or service you asked for. Information security guards that whole journey: confidentiality, integrity and availability.", EMERALD),
    ],
    focusByLesson: ["auth", "encryption"],
    stages: [
      stage("🦠", "تهديد يقترب", "Threat approaches", "تهديد بيحاول يعترض الطريق أو يخدع المستخدم.", "A threat tries to intercept the path or trick the user."),
      stage("🪪", "التحقق من الهوية", "Identity check", "المصادقة بتتأكد إن اللي داخل هو صاحب الحساب.", "Authentication verifies the person signing in is the owner."),
      stage("🔐", "قناة مشفرة", "Encrypted channel", "البيانات ماشية مشفرة عبر TLS، واللي يعترضها يشوف رموز ملخبطة.", "Data travels encrypted over TLS; an interceptor sees scrambled symbols."),
      stage("✅", "خدمة آمنة", "Safe service", "وصلنا للخادم بسرية وسلامة وإتاحة — مثلث CIA.", "We reached the server with confidentiality, integrity and availability."),
    ],
    controls: [
      warn("encryption", "التشفير شغّال", "Encryption on", "البيانات سافرت مكشوفة — أي معترض في الطريق يقدر يقراها.", "Data travelled in plain sight — anyone intercepting could read it."),
      fail("auth", "مصادقة قوية", "Strong authentication", "المصادقة ضعيفة، فالمهاجم دخل كأنه صاحب الحساب ووقفت الرحلة الآمنة.", "Authentication was weak, so the attacker entered as the owner."),
    ],
    done: "عدّينا طبقات الحماية ووصلنا للخدمة بأمان.",
    doneEn: "We passed the protection layers and reached the service safely.",
  },
  "1:4": {
    key: "society",
    title: "موجات التقنية والمجتمع",
    titleEn: "Technology Waves & Society",
    subtitle: "من الحاسوب المركزي للهاتف والسحابة والذكاء الاصطناعي",
    subtitleEn: "From mainframes to phones, cloud and AI",
    layout: "pipeline",
    nodes: [
      n("mainframe", "server", "الحاسوب المركزي", "Mainframe", "حواسيب ضخمة في مؤسسات كبيرة في البداية. كانت أجهزة عملاقة غالية تملكها الحكومات والبنوك والجامعات، ويشتغل عليها متخصصون فقط. من هنا بدأت رحلة الحوسبة قبل ما تصغر الأجهزة وتوصل لكل بيت وجيب.", "Huge computers inside large institutions at first. These were giant, expensive machines owned by governments, banks and universities, operated only by specialists. Computing's journey began there, before devices shrank and reached every home and pocket.", ROYAL),
      n("pc", "screen", "الحاسوب الشخصي", "Personal computer", "التقنية دخلت المكاتب والبيوت. لما صغُر الحاسوب ورخُص سعره، بقى على مكتب الموظف والطالب في البيت والمدرسة. الكتابة والحساب وحفظ الملفات بقت مهام يومية يقدر يعملها أي شخص بنفسه.", "Technology entered offices and homes. When computers became smaller and cheaper, they landed on the desks of employees and students at home and school. Writing, calculating and storing files became daily tasks anyone could do alone.", SKY),
      n("internet", "web", "الإنترنت والسحابة", "Internet & cloud", "الاتصال والتخزين والخدمات بقوا عبر الشبكة. الإنترنت وصّل الأجهزة ببعضها، والسحابة نقلت التخزين والبرامج لخوادم بعيدة توصلها من أي مكان. بدل ما تحمل ملفاتك معاك، بقيت تفتحها من الهاتف أو الحاسوب في أي وقت.", "Connection, storage and services moved onto the network. The internet connected devices together, and the cloud moved storage and programs to distant servers you can reach from anywhere. Instead of carrying your files, you open them from phone or computer at any time.", TEAL),
      n("phone", "phone", "الهاتف الذكي", "Smartphone", "حاسوب كامل في الجيب طول الوقت. الهاتف الذكي جمع الاتصال والكاميرا والإنترنت والتطبيقات في جهاز واحد لا يفارق صاحبه. عشان كده بقى أسرع وسيلة للتعلم والعمل والتواصل، وفي نفس الوقت محتاج استخدامًا واعيًا ومتوازنًا.", "A full computer in the pocket, all the time. The smartphone gathered calls, camera, internet and apps into one device that never leaves its owner. That made it the fastest tool for learning, work and communication — and one that needs conscious, balanced use.", GOLD),
      n("aiiot", "ai", "AI وإنترنت الأشياء", "AI & IoT", "تقنيات ناشئة بتشكّل مجتمع المستقبل. الذكاء الاصطناعي بيتعلم من البيانات ويتنبأ ويساعد في القرار، وإنترنت الأشياء بيوصّل الأجهزة والحساسات ببعضها. التقنيتين دول بيغيّروا الصحة والنقل والصناعة والبيوت الذكية حوالينا.", "Emerging technologies shaping tomorrow's society. AI learns from data, predicts and helps decide, while the Internet of Things connects devices and sensors together. Both are changing health, transport, industry and the smart homes around us.", VIOLET),
      n("society", "city", "المجتمع", "Society", "العمل والتعليم والتواصل اتغيروا مع كل موجة، بإيجابياتها وسلبياتها. كل موجة فتحت فرصًا جديدة في الشغل والتعلم والخدمات، لكنها جابت تحديات زي الخصوصية والإدمان وفجوة الوصول للتقنية. فهم الأثرين معًا بيخليك تستفيد من التقنية من غير ما تسيطر عليك.", "Work, education and communication changed with every wave. Every wave opened new chances in work, learning and services, but also brought challenges like privacy, addiction and unequal access. Understanding both sides lets you benefit from technology without it controlling you.", EMERALD),
    ],
    focusByLesson: ["society"],
    stages: [
      stage("🖥️", "تقنية جديدة", "New technology", "تقنية جديدة بتظهر في المعامل والمؤسسات.", "A new technology appears in labs and institutions."),
      stage("🌍", "انتشار واسع", "Wide spread", "التقنية بتنتشر وتصل للناس في بيوتهم وجيوبهم.", "The technology spreads into homes and pockets."),
      stage("🏙️", "حياة متصلة", "Connected life", "العمل والتعليم والتواصل بيتنظموا حوالين التقنية.", "Work, education and communication reorganize around it."),
      stage("🔮", "أثر مستقبلي", "Future impact", "بنقيم الأثر الإيجابي والسلبي ونستعد للخطوة الجاية.", "We weigh positive and negative effects and prepare for what is next."),
    ],
    controls: [
      warn("access", "وصول عادل للتقنية", "Fair access", "الوصول مش عادل، ففئات كاملة اتأخرت عن الاستفادة.", "Access was unfair, so whole groups were left behind."),
      fail("responsible", "استخدام مسؤول", "Responsible use", "الاستخدام غير المسؤول حوّل فايدة التقنية لضرر ووقف الاستفادة.", "Irresponsible use turned the benefit into harm."),
    ],
    done: "شوفنا الموجة التقنية وهي بتغيّر شكل المجتمع.",
    doneEn: "We watched a technology wave reshape society.",
  },
  "1:5": {
    key: "communications",
    title: "دائرة الاتصال",
    titleEn: "The Communication Circuit",
    subtitle: "مرسل ورسالة وقناة ومستقبل وتغذية راجعة — والتشويش عدو الرسالة",
    subtitleEn: "Sender, message, channel, receiver, feedback — and noise",
    layout: "pipeline",
    nodes: [
      n("sender", "person", "المرسل", "Sender", "اللي بيبدأ الرسالة ويصيغها. المرسل بيختار فكرته ويصيغها في كلمات أو صور تناسب اللي بيكلمه وهدف الرسالة. لو الصياغة غامضة أو الوسيط غلط، الرسالة ممكن توصل مشوّهة حتى لو النية سليمة.", "Who starts and formulates the message. The sender chooses an idea and phrases it in words or images that suit the audience and the goal. If the phrasing is vague or the medium wrong, the message can arrive distorted even with good intentions.", GOLD),
      n("message", "document", "الرسالة", "Message", "المحتوى نفسه: نص أو صوت أو صورة أو فيديو. الرسالة ممكن تكون شرحًا مكتوبًا أو تسجيلًا صوتيًا أو صورة أو فيديو، ومضمونها هو اللي المرسل عاوز يوصّله. وضوح الرسالة وترتيبها بيفرق جدًا في إن المستقبل يفهمها زي ما اتقصدت بالظبط.", "The content itself: text, audio, image or video. A message can be written explanation, a voice recording, an image or a video — its content is what the sender wants to deliver. Clarity and order decide whether the receiver understands it exactly as intended.", SKY),
      n("channel", "channel", "القناة والوسيط", "Channel & medium", "الطريق اللي الرسالة بتمشي فيه، زي الإنترنت أو الموجات. القناة ممكن تكون وجهًا لوجه أو هاتفًا أو بريدًا إلكترونيًا أو شبكة اجتماعية، ولكل قناة سرعتها وحدودها. الاتصال المتزامن زي المكالمة بيحصل لحظيًا، وغير المتزامن زي البريد بيستنى الرد.", "The path the message travels, such as the internet. The channel may be face to face, a phone, email or a social network, each with its own speed and limits. Synchronous communication like a call happens live; asynchronous, like email, waits for a reply.", TEAL),
      n("noise", "orb", "التشويش", "Noise", "أي حاجة بتعطّل وصول الرسالة أو فهمها صح. التشويش ممكن يكون صوتًا عاليًا حوالين المكالمة، أو ضعف شبكة، أو كلمات ملتبسة، أو انشغال المستقبل. كل ما قلّ التشويش، وصلت الرسالة أنقى وكان الفهم أقرب لما قصده المرسل.", "Anything that blocks the message or its correct understanding. Noise can be loud sound around a call, a weak network, ambiguous words, or a distracted receiver. The less noise there is, the cleaner the message arrives and the closer understanding is to what was meant.", CORAL),
      n("receiver", "person", "المستقبل", "Receiver", "اللي بيستلم الرسالة ويفسرها. المستقبل مش بيستلم بس، ده بيفسر الرسالة على ضوء خبرته وسياقه وحالته وقتها. عشان كده نفس الرسالة ممكن تتفهم بطرق مختلفة، والتغذية الراجعة هي اللي بتكشف الفهم الحقيقي.", "Who receives and interprets the message. The receiver does not just receive; they interpret the message through their experience, context and mood. That is why the same message can be understood differently, and feedback reveals the real understanding.", EMERALD),
      n("feedback", "loop", "التغذية الراجعة", "Feedback", "رد المستقبل اللي بيكمل دائرة الاتصال. التغذية الراجعة ممكن تكون ردًا أو سؤالًا أو حتى تعبير وش، وبيها يعرف المرسل إن رسالته وصلت واتفهمت. من غيرها يفضل الاتصال في اتجاه واحد ومليان تخمينات.", "The receiver's response that completes the circuit. Feedback can be a reply, a question or even a facial expression, and through it the sender knows the message arrived and was understood. Without it, communication stays one-way and full of guessing.", VIOLET),
    ],
    focusByLesson: ["channel", "channel", "receiver"],
    stages: [
      stage("🧑", "المرسل يصيغ", "Sender formulates", "المرسل بيجهّز رسالته ويختار شكلها المناسب.", "The sender prepares the message and chooses its form."),
      stage("📡", "القناة تنقل", "Channel carries", "الرسالة ماشية في القناة، متزامنة أو غير متزامنة.", "The message travels the channel, synchronously or not."),
      stage("👂", "المستقبل يفسر", "Receiver interprets", "المستقبل بيستلم ويفهم الرسالة في سياقها.", "The receiver gets the message and understands it in context."),
      stage("↩️", "تغذية راجعة", "Feedback", "الرد بيرجع للمرسل فتكتمل الدائرة ويتأكد الفهم.", "The reply returns to the sender, completing the circuit."),
    ],
    controls: [
      warn("clear", "قناة واضحة بلا تشويش", "Clear channel", "التشويش شوّه الرسالة، فالفهم وصل ناقص.", "Noise distorted the message, so understanding arrived incomplete."),
      fail("feedback", "تغذية راجعة", "Feedback", "من غير تغذية راجعة، المرسل مش عارف الرسالة وصلت واتفهمت ولا لأ.", "Without feedback, the sender cannot know the message landed."),
    ],
    done: "اكتملت دائرة الاتصال من المرسل للمستقبل ورجعت بالتغذية الراجعة.",
    doneEn: "The communication circuit completed, feedback included.",
  },
  "1:6": {
    key: "numbers",
    title: "آلة الأنظمة العددية",
    titleEn: "The Number Systems Machine",
    subtitle: "من الإشارة التناظرية للبت والبايت والست عشري — اضغط مكعبات البتات",
    subtitleEn: "From analog signals to bits, bytes and hex — tap the bit cubes",
    layout: "pipeline",
    nodes: [
      n("wave", "wave", "الإشارة التناظرية", "Analog signal", "قيم مستمرة بتتغير بسلاسة، زي موجة الصوت. صوتك ودرجة الحرارة وضوء الشمس كلها قيم بتتغير باستمرار من غير قفزات، وده معنى التناظري. الحاسوب ما بيفهمش السلاسة دي مباشرة، فلا بد تتحول الأول لقيم رقمية منفصلة.", "Continuous values changing smoothly, like a sound wave. Your voice, temperature and sunlight all change continuously without jumps — that is what analog means. A computer cannot grasp that smoothness directly, so it must first become discrete digital values.", SKY),
      n("sampler", "process", "التحويل الرقمي", "Digitizing", "بنقيس الإشارة في لحظات محددة ونحوّلها لقيم منفصلة. بنقيس الإشارة آلاف المرات في الثانية ونقرّب كل قياس لأقرب قيمة رقمية، فتتحول الموجة لسلسلة أرقام. كل ما زادت العينات والدقة، قربت النسخة الرقمية من الأصل أكتر.", "We sample the signal at set moments into discrete values. We measure the signal thousands of times per second and round each measurement to the nearest digital value, turning the wave into a series of numbers. More samples and precision bring the copy closer to the original.", VIOLET),
      n("bits", "bits", "البتات 0 و1", "Bits 0 and 1", "أصغر وحدة: حالة تشغيل أو إيقاف. اضغط المكعبات تحت وغيّر القيمة. كل بت له وزن حسب مكانه: اللي على الشمال قيمته أكبر، زي خانات العدد العشري بالظبط. جرّب بنفسك: اقلب المكعبات تحت وشوف إزاي قيمة العدد بتتغير مع كل بت.", "The smallest unit: on or off. Tap the cubes below to change the value. Each bit has a weight by its position: the leftmost counts most, just like decimal digits. Try it yourself: flip the cubes below and watch how the number's value changes with every bit.", GOLD),
      n("byte", "byte", "البايت = 8 بت", "Byte = 8 bits", "ثمانية بتات مع بعض يعملوا بايت واحد. البايت الواحد يقدر يمثل 256 قيمة مختلفة، وهو الوحدة اللي بنقيس بيها حجم الملفات: كيلوبايت وميجابايت وجيجابايت. حرف واحد في نص بسيط غالبًا بياخد بايتًا واحدًا في التخزين.", "Eight bits together make one byte. One byte can represent 256 different values, and it is the unit we measure file sizes with: kilobytes, megabytes, gigabytes. A single plain-text character usually takes one byte of storage.", EMERALD),
      n("hex", "document", "النظام الست عشري", "Hexadecimal", "اختصار مقروء للتمثيل الثنائي الطويل. كل رقم ست عشري بيختصر أربعة بتات، فبدل ما تكتب سلسلة طويلة من الأصفار والواحدات تكتب رموزًا قصيرة من 0 إلى F. عشان كده بيُستخدم في الألوان وعناوين الذاكرة وتمثيل البيانات.", "A readable shorthand for long binary strings. Each hexadecimal digit shortens four bits, so instead of a long string of zeros and ones you write short symbols from 0 to F. That is why it is used for colors, memory addresses and data representation.", TEAL),
      n("character", "screen", "حرف مخزّن", "Stored character", "الحروف والأرقام بتتخزن في النهاية كبتات وبايتات. كل حرف له كود رقمي متفق عليه في جداول الترميز زي ASCII ويونيكود، والحاسوب بيخزن الكود لا شكل الحرف. عند العرض يترجم الكود تاني لحرف تشوفه على الشاشة.", "Letters and numbers are ultimately stored as bits and bytes. Every character has an agreed numeric code in encoding tables like ASCII and Unicode, and the computer stores the code, not the letter's shape. On display, the code is translated back into the letter you see.", CORAL),
    ],
    focusByLesson: ["wave", "bits"],
    stages: [
      stage("🌊", "إشارة تناظرية", "Analog signal", "بنبدأ بإشارة مستمرة من العالم الحقيقي.", "We start with a continuous signal from the real world."),
      stage("📐", "أخذ عينات", "Sampling", "بنقيس الإشارة في لحظات محددة ونحوّلها لأرقام.", "We measure the signal at set moments and turn it into numbers."),
      stage("🔢", "بتات وبايتات", "Bits & bytes", "الأرقام بتتكتب بالنظام الثنائي: بتات تتجمع في بايتات.", "Numbers are written in binary: bits grouped into bytes."),
      stage("🔤", "معنى رقمي", "Digital meaning", "البايتات بتتفسر كحروف وألوان وأصوات على الشاشة.", "Bytes are interpreted as letters, colors and sounds on screen."),
    ],
    controls: [
      warn("enoughbits", "بتات كافية", "Enough bits", "البتات قليلة، فالتمثيل الرقمي طلع خشن وفقد تفاصيل.", "Too few bits made the digital representation coarse."),
      fail("encoding", "ترميز صحيح", "Correct encoding", "الترميز غلط، فالبايتات اتفسرت حروف ورموز ملخبطة.", "Wrong encoding turned the bytes into scrambled characters."),
    ],
    done: "الإشارة بقت بتات وبايتات، ورجعت معنى مفهوم على الشاشة.",
    doneEn: "The signal became bits and bytes, then meaning on screen.",
  },
  "1:7": {
    key: "computer",
    title: "داخل الكمبيوتر",
    titleEn: "Inside the Computer",
    subtitle: "إدخال ثم معالجة في CPU وRAM ثم تخزين وإخراج",
    subtitleEn: "Input, processing in CPU and RAM, storage and output",
    layout: "hub",
    nodes: [
      n("input", "keyboard", "وحدات الإدخال", "Input units", "لوحة المفاتيح والفأرة والماسح بيدخلوا البيانات والأوامر. لوحة المفاتيح والفأرة للكتابة والتحكم، والماسح والكاميرا والميكروفون بيدخلوا الصور والصوت. من غير إدخال، الكمبيوتر ما يعرفش إنت عاوز إيه ولا يبدأ أي مهمة.", "Keyboard, mouse and scanner enter data and commands. Keyboard and mouse handle typing and control, while scanner, camera and microphone bring in images and sound. Without input, the computer does not know what you want and cannot start any task.", SKY),
      n("cpu", "cpu", "المعالج CPU", "CPU", "عقل الكمبيوتر: جلب ثم فك ترميز ثم تنفيذ، مليارات المرات في الثانية. المعالج بيكرر دورة ثابتة: يجلب التعليمة من الذاكرة، يفك معناها، ثم ينفذها، وسرعته بتتقاس بالجيجاهرتز وعدد الأنوية. كل برنامج بتفتحه وكل ضغطة زر بتمر في النهاية على المعالج.", "The brain: fetch, decode, execute, billions of times per second. The CPU repeats a fixed cycle: fetch the instruction from memory, decode its meaning, then execute it; its speed is measured in gigahertz and cores. Every program you open and every key press passes through it.", GOLD),
      n("ram", "ram", "الذاكرة RAM", "RAM", "مؤقتة وسريعة، وبتفقد محتواها عند انقطاع الكهرباء. الذاكرة RAM هي مكتب الشغل: البرامج المفتوحة وبياناتها الحالية قاعدة فيها لقربها من المعالج وسرعتها. أول ما الكهرباء تنقطع أو الجهاز يقفل، كل اللي فيها بيتمسح، فالحفظ الدائم مكانه التخزين.", "Temporary and fast; loses its content without power. RAM is the work desk: open programs and their current data sit there because it is fast and close to the CPU. The moment power cuts or the device shuts down, it empties — permanent saving belongs to storage.", EMERALD),
      n("storage", "storage", "التخزين الدائم", "Permanent storage", "القرص/SSD بيحتفظ بالملفات بعد إيقاف التشغيل، أبطأ وأكبر سعة. القرص الصلب أو SSD هو المخزن: نظام التشغيل والبرامج والملفات محفوظة فيه حتى بعد إيقاف الجهاز. سعته أكبر بكتير من RAM لكنه أبطأ، وSSD أسرع وأهدى من القرص التقليدي.", "Disk/SSD keeps files after shutdown; slower, larger. The hard disk or SSD is the warehouse: the operating system, programs and files stay there even after shutdown. Its capacity dwarfs RAM but it is slower, and an SSD is faster and quieter than a traditional disk.", AMBER),
      n("gpu", "process", "بطاقة الرسوميات", "Graphics card", "معالج متخصص في رسم الصور والألعاب ثلاثية الأبعاد. بطاقة الرسوميات فيها آلاف الوحدات الصغيرة بتشتغل بالتوازي على حسابات الصورة والحركة، فتخفف الحمل عن المعالج. عشان كده هي أساسية في الألعاب والمونتاج والتصميم ثلاثي الأبعاد.", "A processor specialized in images and 3D games. A graphics card holds thousands of small units working in parallel on image and motion calculations, lifting that load off the CPU. That is why it is essential for games, video editing and 3D design.", VIOLET),
      n("output", "screen", "وحدات الإخراج", "Output units", "الشاشة والطابعة بيعرضوا نتائج المعالجة. الشاشة بتعرض النصوص والصور، والطابعة بتطلع نسخة ورقية، والسماعات بتوصل الصوت. الإخراج هو النتيجة اللي بتشوفها بعد ما المعالجة تخلص، وبيه تعرف إن مهمتك تمت.", "Screen and printer present the processing results. The screen shows text and images, the printer produces a paper copy, and speakers deliver sound. Output is the result you see after processing finishes, and it tells you your task is done.", TEAL),
    ],
    focusByLesson: ["cpu"],
    stages: [
      stage("⌨️", "إدخال", "Input", "البيانات والأوامر بتدخل من وحدات الإدخال.", "Data and commands enter through input units."),
      stage("🧠", "معالجة في CPU", "CPU processing", "المعالج بيجلب التعليمات من RAM وينفّذها.", "The CPU fetches instructions from RAM and executes them."),
      stage("💾", "ذاكرة وتخزين", "Memory & storage", "الشغل الجاري في RAM، والملفات محفوظة في التخزين الدائم.", "Current work sits in RAM; files live in permanent storage."),
      stage("🖥️", "إخراج", "Output", "النتيجة بتظهر على الشاشة أو تتطبع.", "The result appears on screen or in print."),
    ],
    controls: [
      warn("ram", "ذاكرة RAM كافية", "Enough RAM", "الذاكرة ضيقة، فالكمبيوتر بقى بطيء وهو بيبدّل بين التخزين والذاكرة.", "RAM was tight, so the computer slowed down swapping with storage."),
      fail("storage", "التخزين متاح", "Storage available", "التخزين مش متاح، فالبرنامج والملفات ما اتفتحوش أصلًا.", "Storage was unavailable, so programs and files never opened."),
    ],
    done: "الرحلة كملت: إدخال، معالجة، تخزين، إخراج.",
    doneEn: "The journey completed: input, processing, storage, output.",
  },
  "1:8": {
    key: "network",
    title: "مدينة الشبكة",
    titleEn: "Network City",
    subtitle: "عميل وراوتر وDNS وعنوان IP وبروتوكول وخادم وجدار حماية",
    subtitleEn: "Client, router, DNS, IP address, protocol, server and firewall",
    layout: "hub",
    nodes: [
      n("client", "phone", "العميل", "Client", "جهازك اللي بيطلب الخدمة: صفحة أو ملف أو بريد. العميل ممكن يكون هاتفك أو حاسوبك وهو بيطلب صفحة أو يبعت رسالة أو يفتح تطبيقًا. هو اللي بيبدأ الطلب دائمًا، والخادم هو اللي بيرد عليه بالخدمة المطلوبة.", "Your device requesting a service: page, file or mail. The client can be your phone or computer requesting a page, sending a message or opening an app. It always starts the request, and the server answers it with the service asked for.", EMERALD),
      n("router", "router", "الراوتر", "Router", "يوجّه حزم البيانات بين الشبكات ويصل شبكتك بالإنترنت. الراوتر بيقرأ عنوان كل حزمة بيانات ويختار لها أفضل طريق، زي موظف فرز بيوجّه الطرود لعناوينها. هو كمان اللي بيوصّل شبكة بيتك الداخلية بشبكة الإنترنت العالمية.", "Routes data packets between networks and connects you to the internet. The router reads each data packet's address and picks its best path, like a sorting clerk directing parcels to their addresses. It also connects your home network to the global internet.", GOLD),
      n("dns", "dns", "خادم DNS", "DNS server", "دليل الإنترنت: يحوّل اسم الموقع لعنوان IP رقمي. إنت بتكتب اسمًا سهلًا زي اسم الموقع، وDNS يترجمه لعنوان IP رقمي تفهمه الأجهزة. من غيره كنت هتحفظ أرقامًا طويلة لكل موقع، زي ما تحفظ أرقام الهواتف من غير جهات اتصال.", "The internet's directory: turns site names into IP addresses. You type an easy name like a site's, and DNS translates it into the numeric IP address machines understand. Without it you would memorize long numbers for every site, like phone numbers with no contacts list.", SKY),
      n("ip", "document", "عنوان IP", "IP address", "رقم يميّز كل جهاز على الشبكة عشان الحزم توصله. عنوان IP زي عنوان بيتك بالظبط: بيه تعرف الحزم رايحة فين وترجع الردود لمين. كل جهاز متصل بالشبكة لازم يكون له عنوان يميّزه عن باقي الأجهزة وقت الاتصال.", "A number identifying each device so packets reach it. An IP address is exactly like your home address: packets know where to go, and replies know where to return. Every device on the network needs an address that distinguishes it while connected.", VIOLET),
      n("protocol", "check", "البروتوكول", "Protocol", "قواعد متفق عليها لتبادل البيانات، زي HTTP وTCP/IP. البروتوكول بيحدد شكل الرسالة وترتيبها وإزاي يتم التأكد من وصولها، زي قواعد المرور اللي بتنظم الطريق. HTTP لنقل صفحات الويب، وTCP/IP بيقسم البيانات لحزم ويضمن وصولها مرتبة وكاملة.", "Agreed rules for exchanging data, such as HTTP and TCP/IP. A protocol defines the message format, its order and how delivery is confirmed, like traffic rules organizing a road. HTTP carries web pages, while TCP/IP splits data into packets and ensures they arrive complete and in order.", TEAL),
      n("server", "server", "الخادم", "Server", "جهاز قوي شغال باستمرار بيقدّم الخدمات والبيانات للعملاء. الخادم جهاز أو برنامج شغال على طول عشان يستقبل طلبات عملاء كتير في نفس الوقت ويرد عليها. مواقع الويب والبريد والتخزين السحابي كلها خدمات عايشة على خوادم.", "A powerful always-on machine serving clients. A server is a machine or program running around the clock to receive many clients' requests at once and answer them. Websites, email and cloud storage are all services living on servers.", ROYAL),
      n("firewall", "shield", "جدار الحماية", "Firewall", "يرشّح الحركة الداخلة والخارجة وفق قواعد أمان. جدار الحماية بيقف على باب الشبكة ويفحص كل حركة داخلة وخارجة، فيسمح بالمشروع ويمنع المشبوه. هو خط دفاع مهم، لكنه بيشتغل أحسن مع كلمات مرور قوية وتحديثات مستمرة.", "Filters incoming and outgoing traffic by security rules. The firewall stands at the network's door inspecting all incoming and outgoing traffic, allowing the legitimate and blocking the suspicious. It is a key defense line, but works best with strong passwords and constant updates.", CORAL),
    ],
    focusByLesson: ["router", "dns", "protocol"],
    stages: [
      stage("🧑‍💻", "جهازك يطلب", "Your device asks", "جهازك بيبعت طلب: هات الصفحة أو الملف أو الرسالة.", "Your device sends a request for the page, file or message."),
      stage("📡", "الراوتر والشبكة", "Router & network", "الراوتر بيوصّل الطلب عبر الشبكة، وDNS دلّنا على عنوان الخادم.", "The router carries the request; DNS pointed us to the server's address."),
      stage("🖥️", "الخادم يستقبل", "Server receives", "الخادم بيستقبل الطلب ويدوّر على المطلوب.", "The server receives the request and looks for what was asked."),
      stage("🗄️", "قاعدة البيانات ترد", "Database replies", "الخادم بيجيب البيانات ويرجع بيها في رحلة العودة لجهازك.", "The server fetches the data and sends it back to your device."),
    ],
    controls: [
      warn("encryption", "التشفير شغّال", "Encryption on", "الحزمة سافرت مكشوفة — أي حد في الطريق يقدر يقراها.", "The packet travelled in plain sight — anyone on the way could read it."),
      fail("server", "الخادم شغّال", "Server up", "الخادم واقع، فمفيش طلب بيتلبّى والرحلة وقفت عنده.", "The server is down, so no request can be answered."),
    ],
    done: "وصل الرد لجهازك — دي رحلة أي طلب على الشبكة.",
    doneEn: "The reply reached your device — the journey of any network request.",
  },
  "1:9": {
    key: "database",
    title: "مكتبة قواعد البيانات",
    titleEn: "The Database Library",
    subtitle: "جداول وسجلات وحقول ومفتاح أساسي واستعلام بيطلع اللي تحتاجه بس",
    subtitleEn: "Tables, records, fields, primary keys and precise queries",
    layout: "hub",
    nodes: [
      n("table", "layout", "الجدول", "Table", "صفوف وأعمدة بتنظّم بيانات من نوع واحد. جدول الطلاب مثلًا فيه صف لكل طالب وعمود لكل معلومة عنه، والجداول المنظمة بتخلي البحث والتعديل سريعين ومن غير تكرار. قاعدة البيانات الواحدة ممكن تضم جداول كتير مرتبطة ببعضها.", "Rows and columns organizing data of one kind. A students table, for example, has a row per student and a column per fact about them, and organized tables make searching and editing fast without duplication. One database can hold many linked tables.", SKY),
      n("record", "document", "السجل", "Record", "صف واحد فيه بيانات عنصر واحد، زي طالب واحد. سجل الطالب الواحد بيجمع اسمه وصفه ودرجاته في صف واحد متماسك. لو حذفت سجلًا أو عدّلته، إنت بتتعامل مع عنصر واحد بس من غير ما تبوّظ باقي البيانات.", "One row holding one item's data, such as one student. One student's record gathers their name, class and grades in a single coherent row. Deleting or editing a record touches one item only, without disturbing the rest of the data.", EMERALD),
      n("field", "data", "الحقل", "Field", "عمود واحد: الاسم، الصف، الدرجة… الحقل له اسم ونوع: الاسم نص، والدرجة رقم، وتاريخ الميلاد تاريخ، والنوع بيمنع إدخال بيانات غلط في مكانها. أعمدة الجدول هي الحقول، وصفوفه هي السجلات.", "One column: name, class, grade… A field has a name and a type: name is text, grade is a number, birth date is a date, and the type prevents wrong data entering. A table's columns are its fields, and its rows are its records.", VIOLET),
      n("key", "lock", "المفتاح الأساسي", "Primary key", "قيمة فريدة لكل سجل لا تتكرر أبدًا. المفتاح الأساسي زي الرقم القومي أو كود الطالب: لا يتكرر ولا يبقى فارغًا، وبيه نميّز كل سجل ونربط الجداول ببعضها. لو تكرر المفتاح، ضاعت القدرة على التمييز بين السجلات.", "A unique value for every record, never repeated. The primary key is like a national ID or student code: never repeated, never empty, and it distinguishes each record and links tables together. If it repeats, records can no longer be told apart.", GOLD),
      n("query", "process", "الاستعلام", "Query", "طلب دقيق بيستخرج السجلات اللي تحقق شرطك بس. الاستعلام ممكن يطلب كل الطلاب اللي درجاتهم فوق حد معين، أو يرتب النتائج ويجمعها في ثوانٍ. بدل ما تقلّب في آلاف السجلات بإيدك، الاستعلام بيجيب لك المطلوب بالظبط.", "A precise request extracting only matching records. A query can ask for all students whose grades pass a certain mark, or sort and total results in seconds. Instead of flipping through thousands of records by hand, the query brings exactly what you need.", TEAL),
      n("result", "chart", "النتيجة", "Result", "البيانات المطلوبة جاهزة للعرض أو القرار. النتيجة ممكن تتعرض في جدول أو تقرير أو رسم بياني، أو تدخل في قرار زي اختيار المتفوقين. جودة النتيجة واقفة على جودة البيانات ودقة الاستعلام اللي طلبها.", "The requested data, ready to display or decide with. The result can be shown as a table, report or chart, or feed a decision like choosing top students. Its quality stands on the quality of the data and the precision of the query that asked for it.", CORAL),
    ],
    focusByLesson: ["table"],
    stages: [
      stage("🗂️", "جدول منظّم", "Organized table", "البيانات متخزنة في جداول: سجلات وحقول ومفتاح أساسي.", "Data sits in tables: records, fields and a primary key."),
      stage("🔑", "تمييز بالمفتاح", "Key identification", "المفتاح الأساسي بيميّز كل سجل عن غيره من غير تكرار.", "The primary key tells every record apart, with no repeats."),
      stage("🔎", "استعلام دقيق", "Precise query", "الاستعلام بيدوّر بشرطك ويستخرج المطابق بس.", "The query searches by your condition and extracts only matches."),
      stage("📋", "نتيجة جاهزة", "Ready result", "النتيجة وصلت مرتبة وجاهزة للاستخدام.", "The result arrived organized and ready to use."),
    ],
    controls: [
      warn("primarykey", "مفتاح أساسي فريد", "Unique primary key", "من غير مفتاح فريد، السجلات اتلخبطت وبقى صعب نميّزها.", "Without a unique key, records got confused with each other."),
      fail("validquery", "استعلام صحيح", "Valid query", "الاستعلام مكتوب غلط، فقاعدة البيانات ما فهمتش المطلوب.", "The query was written wrong, so the database could not understand it."),
    ],
    done: "الاستعلام طلّع المطلوب بالظبط من قلب الجدول.",
    doneEn: "The query extracted exactly what was needed from the table.",
  },
  "1:10": {
    key: "data-analysis",
    title: "منجم تحليل البيانات",
    titleEn: "The Data Analysis Mine",
    subtitle: "جمع وتنظيف ورسوم تكشف الأنماط وقرار في الآخر",
    subtitleEn: "Collect, clean, visualize patterns, then decide",
    layout: "pipeline",
    nodes: [
      n("raw", "data", "بيانات خام", "Raw data", "أرقام متجمعة من مصادر مختلفة ولسه فيها أخطاء. البيانات الخام بتيجي من استبيانات أو حساسات أو سجلات، وغالبًا فيها قيم ناقصة وتكرار وأخطاء إدخال. التعامل معها على حالها كده بيطلع نتائج مضللة مهما كانت الأدوات قوية.", "Numbers gathered from sources, still containing errors. Raw data comes from surveys, sensors or records, and often contains missing values, duplicates and entry errors. Using it as-is produces misleading results no matter how powerful the tools are.", SKY),
      n("clean", "process", "التنظيف", "Cleaning", "حذف التكرار ومعالجة الناقص والشاذ قبل أي تحليل. التنظيف بيحذف المكرر، ويعالج الناقص، ويراجع القيم الشاذة اللي ممكن تكون خطأ إدخال. الخطوة دي بتاخد وقت، لكنها أساس أي تحليل يتصدق ويتبنى عليه قرار.", "Removing duplicates and handling missing or odd values first. Cleaning removes duplicates, handles missing values and reviews outliers that may be entry errors. This step takes time, but it is the foundation of any analysis worth trusting and deciding on.", GOLD),
      n("chart", "chart", "التمثيل بالرسوم", "Visualization", "الرسوم بتكشف الأنماط اللي الأرقام لوحدها بتخفيها. الأعمدة للمقارنة، والخطوط لاتجاه التغير عبر الزمن، والدائرة لنسب الأجزاء من الكل. الرسم الصح بيخلي العين تلقط الفرق والاتجاه في ثوانٍ بدل قراءة جدول طويل.", "Charts reveal patterns numbers alone hide. Bars compare, lines show change over time, and pies show parts of a whole. The right chart lets the eye catch differences and trends in seconds instead of reading a long table.", EMERALD),
      n("pattern", "orb", "النمط المكتشف", "Discovered pattern", "علاقة أو اتجاه واضح: مبيعات بتزيد آخر الأسبوع مثلًا. النمط ممكن يكون علاقة بين متغيرين أو موسمية بتتكرر أو فئة سلوكها مختلف عن الباقي. اكتشافه هو لحظة التحليل الحقيقية، لأنه بيحوّل الأرقام لفهم يقدر يتنبأ ويوجّه.", "A clear relationship or trend, such as weekend sales rising. A pattern can be a relationship between two variables, a repeating seasonality, or a group behaving differently from the rest. Discovering it is analysis's real moment, turning numbers into understanding that predicts and guides.", VIOLET),
      n("decision", "check", "القرار", "Decision", "النتيجة الجيدة بتقود لقرار أفضل. القرار المبني على بيانات منظفة ونمط واضح أأمن من القرار المبني على انطباع أو تخمين. وبعد التنفيذ بنقيس النتيجة، فتتغذى دورة تحليل جديدة ببيانات أحدث.", "A good result leads to a better decision. A decision built on cleaned data and a clear pattern is safer than one built on impression or guessing. After acting, we measure the outcome, feeding a new analysis cycle with fresher data.", TEAL),
    ],
    focusByLesson: ["chart"],
    stages: [
      stage("🧺", "جمع البيانات", "Collect", "بنجمع البيانات من مصدرها الخام.", "We collect data from its raw source."),
      stage("🧹", "تنظيف وترتيب", "Clean & organize", "بننضّف التكرار والناقص والشاذ قبل التحليل.", "We clean duplicates, missing and odd values before analysis."),
      stage("📊", "رسوم وأنماط", "Charts & patterns", "الرسوم بتظهر النمط والعلاقات بوضوح.", "Charts make the pattern and relationships visible."),
      stage("🎯", "قرار مبني على دليل", "Evidence-based decision", "بنقرر بناء على النمط المكتشف، مش على التخمين.", "We decide from the discovered pattern, not from guessing."),
    ],
    controls: [
      warn("clean", "تنظيف البيانات", "Clean the data", "بيانات قذرة = نتائج مضللة، والنمط اللي ظهر مش موثوق.", "Dirty data means misleading results; the pattern is not trustworthy."),
      fail("enough", "بيانات كافية", "Enough data", "البيانات قليلة جدًا، فأي نمط هيطلع صدفة مش حقيقة.", "Too little data: any pattern would be coincidence, not truth."),
    ],
    done: "من أرقام خام وصلنا لنمط واضح وقرار.",
    doneEn: "From raw numbers we reached a clear pattern and a decision.",
  },
  "1:11": {
    key: "simulation",
    title: "محاكاة الطابور",
    titleEn: "The Queue Simulation",
    subtitle: "نموذج آمن ورخيص بيجرّب النظام الحقيقي من غير مخاطرة",
    subtitleEn: "A safe, cheap model that tries the real system without risk",
    layout: "pipeline",
    nodes: [
      n("arrivals", "person", "الواصلون", "Arrivals", "ناس أو طلبات بتوصل بمعدل معين. معدل الوصول بيفرق جدًا: لو الناس بتوصل أسرع من قدرة الخدمة، الطابور بيطول مهما كانت الخدمة سريعة. في المحاكاة بنغيّر المعدل ونشوف أثره قبل ما يحصل في الواقع.", "People or requests arriving at some rate. The arrival rate matters greatly: if people arrive faster than service can handle, the queue grows however fast the service is. In simulation we change the rate and see its effect before it happens in reality.", SKY),
      n("queue", "queue", "الطابور Queue", "Queue", "الأول دخولًا هو الأول خروجًا FIFO. الطابور بينظّم الانتظار بعدالة: اللي وصل الأول يتخدم الأول، وده مبدأ FIFO المستخدم في الطباعة والبنوك وأنظمة التشغيل. طول الطابور ووقت الانتظار هما أهم ما تقيسه المحاكاة هنا.", "First in, first out — FIFO. The queue organizes waiting fairly: whoever arrived first is served first — the FIFO principle used in printing, banks and operating systems. Queue length and waiting time are what this simulation mainly measures.", GOLD),
      n("service", "process", "نقاط الخدمة", "Service points", "شبابيك أو خوادم بتخدم اللي في أول الطابور. كل نقطة خدمة لها زمن بتاخده في إنهاء الطلب، وعدد النقاط بيحدد قدرة النظام كله. زيادة شباك واحد ممكن تقصّر الانتظار جدًا، والمحاكاة بتحسب لك المكسب قبل ما تدفع تكلفته.", "Windows or servers serving the front of the queue. Each service point takes time to finish a request, and their number sets the whole system's capacity. Adding one window can cut waiting sharply, and simulation calculates the gain before you pay its cost.", EMERALD),
      n("model", "ai", "النموذج الحاسوبي", "Computer model", "نسخة مبسطة من النظام الحقيقي بنجرّب عليها بأمان. النموذج بيحتفظ بالعناصر المؤثرة بس: معدل الوصول وعدد الشبابيك وزمن الخدمة، ويتجاهل التفاصيل اللي ما بتغيّرش النتيجة. لو النموذج بعيد عن الواقع، نتائجه مش هتنطبق عليه مهما بدت دقيقة.", "A simplified copy of the real system we experiment on safely. The model keeps only the elements that matter — arrival rate, number of windows, service time — and ignores details that do not change the result. If it drifts from reality, its results will not apply however precise they look.", VIOLET),
      n("result", "chart", "نتيجة «ماذا لو؟»", "What-if result", "نغيّر عدد الشبابيك ونشوف الانتظار هيبقى قد إيه. سؤال «ماذا لو؟» هو قلب المحاكاة: ماذا لو زودنا شباكًا أو غيّرنا مواعيد الذروة؟ الإجابة بتطلع أرقامًا لوقت الانتظار وطول الطابور تقارن بينها وتختار الأفضل بأمان.", "Change the number of windows and see the waiting time. The what-if question is simulation's heart: what if we add a window or shift peak hours? The answer comes as waiting-time and queue-length numbers you compare to choose the best option safely.", TEAL),
    ],
    focusByLesson: ["model"],
    stages: [
      stage("🚶", "وصول الطلبات", "Arrivals", "الطلبات بتوصل وبتدخل الطابور بترتيبها.", "Requests arrive and join the queue in order."),
      stage("🧍🧍", "انتظار في الطابور", "Waiting in queue", "كل واحد بيستنى دوره: الأول دخولًا الأول خروجًا.", "Everyone waits their turn: first in, first out."),
      stage("🎟️", "الخدمة", "Service", "نقاط الخدمة بتخلّص الطلبات واحد ورا التاني.", "Service points finish requests one after another."),
      stage("📈", "قياس النتيجة", "Measure the result", "بنقيس وقت الانتظار ونقرر: نزود شباك ولا لأ؟", "We measure waiting time and decide: add a window or not?"),
    ],
    controls: [
      warn("accurate", "نموذج دقيق", "Accurate model", "النموذج بعيد عن الواقع، فالنتيجة مش هتنطبق على النظام الحقيقي.", "The model is far from reality, so results will not transfer."),
      fail("servicepoints", "نقاط خدمة كافية", "Enough service points", "نقاط الخدمة قليلة، فالطابور انفجر والانتظار بقى لا يُحتمل.", "Too few service points: the queue exploded."),
    ],
    done: "المحاكاة قالت لنا النتيجة من غير ما نعطّل النظام الحقيقي.",
    doneEn: "The simulation gave the answer without disturbing the real system.",
  },
  "1:12": {
    key: "programming",
    title: "مصنع الخوارزميات",
    titleEn: "The Algorithm Factory",
    subtitle: "مشكلة وخطوات مرتبة ومتغيرات وشروط وحلقات لحد الناتج",
    subtitleEn: "Problem, ordered steps, variables, conditions and loops",
    layout: "pipeline",
    nodes: [
      n("problem", "document", "المشكلة", "Problem", "اللي عاوزين نحله، محدد بوضوح من الأول. تحديد المشكلة يعني تعرف المدخلات إيه والمخرجات المطلوبة إيه وحدود الحل فين. نص أخطاء البرمجة بيبدأ من فهم ناقص للمشكلة، مش من كتابة الكود نفسه.", "What we want to solve, defined clearly first. Defining the problem means knowing the inputs, the required outputs and the solution's limits. Half of programming errors start from an incomplete understanding of the problem, not from the code itself.", CORAL),
      n("algorithm", "layout", "الخوارزمية", "Algorithm", "خطوات مرتبة ومحددة بتنتهي بحل المشكلة. الخوارزمية لازم تكون واضحة ومحددة وتنتهي بعد خطوات معدودة، وممكن تترسم بمخطط انسيابي أو تتكتب كودًا زائفًا قبل البرمجة. هي خطة الحل، والبرنامج هو تنفيذها بلغة يفهمها الحاسوب.", "Ordered, definite steps ending in a solution. An algorithm must be clear, definite and finish after a countable number of steps; it can be drawn as a flowchart or written as pseudocode before programming. It is the solution plan; the program executes it in a language the computer understands.", GOLD),
      n("variable", "data", "المتغيرات", "Variables", "صناديق ليها اسم وقيمة بنحفظ فيها البيانات. المتغير صندوق له اسم يدل على معناه وقيمة بتتغير أثناء التشغيل، زي مجموع الدرجات أو عدّاد المحاولات. اختيار اسم واضح للمتغير بيخلي الكود مقروءًا وأسهل في التصحيح.", "Named boxes holding values. A variable is a box with a meaningful name and a value that changes while running, like a grades total or an attempts counter. A clear variable name makes code readable and easier to fix.", SKY),
      n("condition", "check", "الشرط", "Condition", "بيختار الطريق: لو حصل كذا اعمل كذا، وإلا اعمل غيره. الشرط بيختبر قيمة صح أو غلط، وعلى أساسها البرنامج يختار طريقه: لو الدرجة كافية يطبع «ناجح» وإلا يطبع «يحتاج مراجعة». من غير الشروط، البرنامج هينفذ نفس الخطوات مهما اختلفت البيانات.", "Chooses the path: if this, do that; else, do the other. A condition tests true or false, and the program chooses its path accordingly: if the grade is enough it prints pass, else needs review. Without conditions, a program would run the same steps whatever the data.", EMERALD),
      n("loop", "loop", "الحلقة", "Loop", "تكرار من غير إعادة كتابة، ولازم تنتهي في الآخر. الحلقة بتكرر خطوات لحد ما شرط الوقوف يتحقق، زي جمع درجات كل الطلاب واحدًا واحدًا. أهم قاعدة: لازم يكون فيه ما يقرّب الحلقة من النهاية، وإلا علّق البرنامج في تكرار لا نهائي.", "Repetition without rewriting — and it must end. A loop repeats steps until its stopping condition is met, like adding every student's grade one by one. The key rule: something must move it toward ending, or the program hangs in endless repetition.", VIOLET),
      n("output", "screen", "البرنامج والناتج", "Program & output", "الخوارزمية بتتكتب بلغة برمجة وتطلع الناتج. البرنامج هو الخوارزمية مكتوبة بلغة برمجة دقيقة، وتشغيله بينتج الناتج المطلوب على الشاشة أو في ملف. اختبار الناتج بحالات مختلفة هو اللي بيأكد إن الحل صح فعلًا.", "The algorithm is written in a programming language and produces output. The program is the algorithm written in a precise programming language, and running it produces the required output on screen or in a file. Testing that output with different cases is what proves the solution truly works.", TEAL),
    ],
    focusByLesson: ["algorithm", "loop"],
    stages: [
      stage("❓", "فهم المشكلة", "Understand the problem", "بنحدد المدخلات والمطلوب بالظبط قبل أي كود.", "We define inputs and the goal exactly before any code."),
      stage("🧭", "خطوات الخوارزمية", "Algorithm steps", "بنرتب الحل خطوات واضحة بتنتهي أكيد.", "We order the solution into clear steps that surely end."),
      stage("🔁", "شروط وحلقات", "Conditions & loops", "البرنامج بيقرر ويكرر حسب البيانات اللي داخلة.", "The program decides and repeats based on the input data."),
      stage("▶️", "تشغيل وناتج", "Run & output", "الكود بيشتغل ويطلع الناتج المطلوب.", "The code runs and produces the required output."),
    ],
    controls: [
      warn("condition", "شرط صحيح", "Correct condition", "الشرط غلط، فالبرنامج اختار الطريق الغلط في حالات مهمة.", "The condition was wrong, so the program took wrong paths."),
      fail("loopends", "الحلقة بتنتهي", "Loop terminates", "الحلقة ما بتنتهيش، فالبرنامج علّق ومفيش ناتج طلع.", "The loop never ends, so the program hung with no output."),
    ],
    done: "الخوارزمية بقت برنامج شغال وطلّع الناتج.",
    doneEn: "The algorithm became a running program with output.",
  },
  "1:13": {
    key: "genai",
    title: "استوديو الذكاء التوليدي",
    titleEn: "The Generative AI Studio",
    subtitle: "بيانات ضخمة ونموذج يتعلم الأنماط ويولّد محتوى — والتحقق عليك",
    subtitleEn: "Huge data, a model learning patterns, generated content — verification is yours",
    layout: "neural",
    nodes: [
      n("training", "data", "بيانات التدريب الضخمة", "Huge training data", "نصوص وصور بكميات هائلة بيتعلم منها النموذج الأنماط. النموذج التوليدي بيقرأ كميات هائلة من النصوص والصور أثناء التدريب، وبيتعلم العلاقات والأنماط اللي بتربط أجزاءها. جودة البيانات دي وتنوعها بيحددوا جودة ما سيولّده بعد كده.", "Massive texts and images the model learns patterns from. A generative model reads enormous amounts of text and images during training, learning the relationships and patterns linking their parts. The quality and diversity of that data determine the quality of what it later generates.", SKY),
      n("model", "ai", "النموذج التوليدي", "Generative model", "بيتعلم الأنماط ويولّد محتوى جديد يشبهها، مش بينسخ بس. النموذج ما بيحفظش النصوص وينسخها، لكنه بيتنبأ بالكلمة أو الجزء الأرجح بناء على الأنماط اللي اتعلمها. عشان كده ناتجه جديد كل مرة، وممكن يكون مقنعًا في الشكل وغلط في المضمون.", "Learns patterns and generates new similar content, not mere copying. The model does not memorize and copy texts; it predicts the most likely next word or part from learned patterns. That is why its output is new each time, and can look convincing while being wrong in content.", VIOLET),
      n("prompt", "prompt", "طلبك Prompt", "Your prompt", "التعليمة اللي بتوجّه النموذج للي عاوزه. الطلب الواضح بيحدد المطلوب والشكل والجمهور، زي: اشرح الفكرة لطالب ثانوي في خمسة أسطر بمثال. كل ما كان طلبك أدق، قرب الناتج من اللي في بالك وقلّت الحاجة لإعادة المحاولة.", "The instruction steering the model to what you want. A clear prompt specifies the task, form and audience, like: explain this idea to a secondary student in five lines with an example. The more precise your prompt, the closer the output to what you had in mind.", GOLD),
      n("generated", "media", "المحتوى المولّد", "Generated content", "نص أو صورة جديدة، ممكن تبقى مبهرة وممكن تغلط بثقة. المحتوى المولّد ممكن يكون مقالًا أو صورة أو كودًا يبدو احترافيًا من أول نظرة، لكنه قد يحمل أخطاء أو معلومات مختلقة بثقة. شكله الجميل مش دليل على صحته أبدًا.", "New text or image — possibly dazzling, possibly confidently wrong. Generated content can be an article, image or code that looks professional at first glance, yet may carry errors or confidently invented facts. Its polished look is never proof that it is correct.", EMERALD),
      n("verify", "check", "التحقق البشري", "Human verification", "مراجعة الأرقام والحقائق قبل الاعتماد، دائمًا. التحقق يعني تراجع الأرقام والتواريخ والأسماء من مصدر موثوق قبل ما تستخدم الناتج أو تنشره. الإنسان هو المسؤول في النهاية، والنموذج مجرد مساعد سريع لا يتحمل نتيجة خطئه.", "Checking numbers and facts before relying on them, always. Verification means checking numbers, dates and names against a trusted source before using or publishing the output. The human remains responsible in the end; the model is just a fast assistant that bears no consequence for its errors.", CORAL),
    ],
    focusByLesson: ["generated"],
    stages: [
      stage("📚", "تعلم من البيانات", "Learn from data", "النموذج اتدرب على بيانات ضخمة واتعلم أنماطها.", "The model trained on huge data and learned its patterns."),
      stage("✍️", "طلب واضح", "Clear prompt", "بتكتب طلبك وبتحدد الشكل والمطلوب.", "You write your prompt and specify form and goal."),
      stage("✨", "توليد المحتوى", "Generate content", "النموذج بيولّد محتوى جديد على نفس الأنماط.", "The model generates new content following those patterns."),
      stage("🔍", "تحقق قبل الاعتماد", "Verify before relying", "بتراجع الحقائق والأرقام بنفسك قبل ما تعتمد الناتج.", "You check facts and numbers yourself before relying on the output."),
    ],
    controls: [
      warn("verify", "تحقق بشري", "Human verification", "اعتمدت الناتج من غير تحقق — ممكن يكون فيه «هلوسة» بثقة تامة.", "You relied on it unchecked — it may contain confident hallucinations."),
      fail("prompt", "طلب واضح ومحدد", "Clear, specific prompt", "الطلب غامض، فالناتج طلع بعيد عن اللي كنت عاوزه.", "The prompt was vague, so the output missed what you wanted."),
    ],
    done: "اتولّد المحتوى واتحقق منه — كده الاستخدام مسؤول.",
    doneEn: "Content generated and verified — responsible use.",
  },
  "2:1": {
    key: "ai-society",
    title: "الذكاء الاصطناعي والمجتمع",
    titleEn: "AI & Society",
    subtitle: "موجات تقنية وبيانات ونماذج وتطبيقات وأسئلة أخلاقية",
    subtitleEn: "Tech waves, data, models, applications and ethical questions",
    layout: "arc",
    nodes: [
      n("waves", "city", "موجات التحول", "Transformation waves", "كل موجة تقنية بتعيد تشكيل العمل والتعليم والعلاقات. من الحاسوب المركزي للشخصي للإنترنت للهاتف الذكي، كل موجة غيّرت شكل الشغل والتعليم والتواصل بين الناس. موجة الذكاء الاصطناعي الحالية بتعمل نفس الشيء لكن بسرعة أكبر، ففهمها بقى ضرورة مش رفاهية.", "Each tech wave reshapes work, education and relationships. From mainframe to personal computer to internet to smartphone, each wave changed the shape of work, education and communication. Today's AI wave is doing the same, only faster, so understanding it is a necessity, not a luxury.", ROYAL),
      n("data", "data", "البيانات", "Data", "وقود أنظمة الذكاء الاصطناعي ومصدر تعلمها. النموذج لا يتعلم من فراغ؛ البيانات هي أمثلته اللي بيستخرج منها الأنماط، وكل ما كانت أكتر وأدق وأعدل، كان تعلمه أصح. بيانات ناقصة أو متحيزة بتعلّمه دروسًا غلط من البداية.", "The fuel of AI systems and the source of their learning. A model does not learn from nothing; data is its examples from which it extracts patterns, and the more plentiful, accurate and fair it is, the sounder the learning. Missing or biased data teaches it wrong lessons from the start.", SKY),
      n("model", "ai", "نموذج الذكاء الاصطناعي", "AI model", "بيتعلم أنماط من البيانات ويطلع تنبؤات أو قرارات. النموذج بيحوّل البيانات اللي اتدرب عليها لقواعد داخلية يقدر يطبقها على حالات جديدة ما شافهاش قبل كده. قوته في التعميم، وخطورته إنه قد يعمم تحيز بياناته بنفس الثقة.", "Learns patterns from data and produces predictions or decisions. The model turns its training data into internal rules it can apply to new cases it has never seen. Its strength is generalization, and its danger is generalizing its data's bias with the same confidence.", VIOLET),
      n("apps", "phone", "التطبيقات اليومية", "Daily applications", "صحة ونقل وصناعة وخدمات حوالينا طول الوقت. في الصحة بيساعد في قراءة الأشعة، وفي النقل بيوجهك لأسرع طريق، وفي الصناعة بيتنبأ بأعطال الماكينات قبل حدوثها. التطبيقات دي حوالينا طول الوقت حتى لو ما لاحظناش إن وراها ذكاء اصطناعي.", "Health, transport, industry and services all around us. In health it helps read scans, in transport it routes you the fastest way, and in industry it predicts machine failures before they happen. These applications surround us constantly, even when we do not notice the AI behind them.", EMERALD),
      n("society", "person", "المجتمع", "Society", "الناس اللي بتتأثر بالنظام وبتستخدمه كل يوم. المجتمع هو اللي بيكسب من النظام أو يتضرر منه: وظائف تتغير، ومهارات جديدة بتتطلب، وخدمات بتوصل لناس أكتر. عشان كده قرارات الذكاء الاصطناعي مش تقنية بس، دي قرارات اجتماعية كمان.", "The people affected by and using the system daily. Society is who gains from the system or is harmed by it: jobs change, new skills are demanded, and services reach more people. That is why AI decisions are not only technical; they are social decisions too.", GOLD),
      n("ethics", "shield", "الأخلاقيات", "Ethics", "تحيز وخصوصية وشفافية ومساءلة لازم تتحسم. الأخلاقيات بتسأل: هل البيانات متحيزة؟ وهل خصوصية الناس محمية؟ وهل قرار النظام قابل للتفسير والمحاسبة؟ من غير إجابات واضحة، النظام القوي تقنيًا ممكن يظلم ناسًا حقيقيين.", "Bias, privacy, transparency and accountability must be addressed. Ethics asks: is the data biased, is people's privacy protected, and can the system's decision be explained and held to account? Without clear answers, a technically strong system can wrong real people.", CORAL),
    ],
    focusByLesson: ["waves", "model", "apps", "ethics"],
    stages: [
      stage("🌊", "موجة تقنية", "Tech wave", "تقنية جديدة بتعيد تشكيل المجتمع والعمل.", "A new technology reshapes society and work."),
      stage("🧠", "بيانات ونموذج", "Data & model", "النموذج بيتعلم من البيانات ويتنبأ.", "The model learns from data and predicts."),
      stage("🏥", "تطبيق حقيقي", "Real application", "النظام بيشتغل في الصحة أو النقل أو الصناعة.", "The system runs in health, transport or industry."),
      stage("⚖️", "مراجعة أخلاقية", "Ethical review", "بنراجع التحيز والخصوصية والمساءلة قبل التوسع.", "We review bias, privacy and accountability before scaling."),
    ],
    controls: [
      warn("dataquality", "بيانات عادلة وجيّدة", "Fair, good data", "البيانات متحيزة، فالنموذج ورث التحيز وطلّعه في قراراته.", "Biased data made the model inherit and output that bias."),
      fail("safeguards", "ضوابط أخلاقية", "Ethical safeguards", "من غير ضوابط، الضرر على الناس وقّف النظام كله.", "Without safeguards, harm to people stopped the whole system."),
    ],
    done: "النظام اشتغل في المجتمع بضوابط أخلاقية واضحة.",
    doneEn: "The system served society with clear ethical safeguards.",
  },
  "2:2": {
    key: "cybersecurity",
    title: "قلعة الأمن السيبراني",
    titleEn: "The Cybersecurity Fortress",
    subtitle: "دفاع بطبقات: هوية وتشفير وجدار حماية ومراقبة واستجابة للحوادث",
    subtitleEn: "Layered defense: identity, encryption, firewall, monitoring, response",
    layout: "layers",
    nodes: [
      n("identity", "person", "الهوية والمصادقة", "Identity & authentication", "إثبات الهوية قبل أي صلاحية. الهوية بتثبت مين إنت، والصلاحية بتحدد مسموح لك بإيه، والاتنين لازم يمشوا معًا بأقل صلاحيات ممكنة. مصادقة قوية بعاملين بتقفل أغلب محاولات الدخول غير المشروع من بابها.", "Proving identity before any permission. Identity proves who you are, permission defines what you may do, and both must walk together with the least privilege possible. Strong two-factor authentication shuts most unauthorized entry attempts at the door.", SKY),
      n("encryption", "lock", "التشفير والتجزئة", "Encryption & hashing", "متماثل وغير متماثل بمفتاحين عام وخاص، وتجزئة للتحقق من السلامة. التشفير المتماثل بمفتاح واحد سريع للبيانات الكبيرة، وغير المتماثل بمفتاحين عام وخاص لتبادل المفاتيح والتوقيع الرقمي. والتجزئة بصمة لا تُعكس، بيها نتأكد إن البيانات ما اتعدلتش في الطريق.", "Symmetric and asymmetric with public/private keys; hashing checks integrity. Symmetric encryption with one key is fast for large data; asymmetric, with public and private keys, exchanges keys and signs digitally. Hashing is an irreversible fingerprint proving data was not altered on the way.", GOLD),
      n("firewall", "shield", "جدار الحماية والتقسيم", "Firewall & segmentation", "تقسيم الشبكة بيحدّ من انتشار أي هجوم. تقسيم الشبكة لأجزاء معزولة بيخلي اختراق جزء ما يوصلش للباقي، زي أبواب داخلية في قلعة. مع جدار الحماية وقواعد وصول دقيقة، بيتحاصر الهجوم في أضيق نطاق ممكن.", "Segmenting the network limits any attack's spread. Segmenting the network into isolated parts keeps a breach in one part from reaching the rest, like inner doors in a fortress. With the firewall and precise access rules, an attack is contained in the narrowest possible scope.", CORAL),
      n("monitoring", "screen", "المراقبة والاكتشاف", "Monitoring & detection", "عيون صاحية بتلقط النشاط المشبوه بدري. المراقبة بتجمع سجلات الدخول وحركة الشبكة وتنبّه عند أي سلوك شاذ، زي دخول في وقت غريب أو من مكان بعيد. الاكتشاف المبكر بيفرق بين حادث صغير وكارثة كاملة.", "Watchful eyes catching suspicious activity early. Monitoring collects login records and network traffic and alerts on abnormal behavior, like a login at an odd hour or from far away. Early detection is the difference between a small incident and a full disaster.", TEAL),
      n("response", "process", "الاستجابة للحوادث", "Incident response", "اكتشاف ثم احتواء ثم إزالة ثم تعافٍ وتعلّم. الاستجابة المنظمة بتبدأ باكتشاف الحادث ثم احتوائه بعزل الجزء المصاب، ثم إزالة سبب الهجوم والتعافي من النسخ الاحتياطية. آخر خطوة هي التعلم: إيه اللي حصل وإزاي ما يتكررش؟", "Detect, contain, eradicate, recover and learn. Organized response starts with detecting the incident, containing it by isolating the affected part, removing the attack's cause, then recovering from backups. The last step is learning: what happened, and how do we prevent a repeat?", EMERALD),
      n("risk", "chart", "إدارة المخاطر", "Risk management", "تقييم احتمالية الخطر وأثره وترتيب الأولويات. إدارة المخاطر بتوزن احتمالية حدوث الخطر وحجم ضرره لو حصل، فتتوجه الحماية لأخطر النقاط أولًا. مفيش حماية مطلقة، لكن فيه أولويات ذكية بتقلل الخطر لمستوى مقبول.", "Assessing likelihood and impact to set priorities. Risk management weighs how likely a threat is against how much damage it would cause, directing protection to the most dangerous points first. There is no absolute protection, only smart priorities that reduce risk to an acceptable level.", VIOLET),
    ],
    focusByLesson: ["encryption", "firewall", "response"],
    stages: [
      stage("🪪", "تحقق من الهوية", "Verify identity", "المصادقة القوية بتفتح الباب لصاحبه بس.", "Strong authentication opens the door only to its owner."),
      stage("🔐", "تشفير وحماية", "Encrypt & protect", "البيانات محمية أثناء النقل والتخزين.", "Data is protected in transit and at rest."),
      stage("🧱", "دفاع الشبكة", "Network defense", "الجدار والتقسيم بيوقفوا انتشار الهجوم.", "Firewall and segmentation stop the attack spreading."),
      stage("🚨", "استجابة وتعافٍ", "Respond & recover", "الحادث اتحتوى واتعافينا واتعلمنا منه.", "The incident was contained; we recovered and learned."),
    ],
    controls: [
      warn("encryption", "تشفير قوي", "Strong encryption", "التشفير ضعيف أو مقفول، فالبيانات اتعرضت للقراءة والتعديل.", "Weak or off encryption exposed data to reading and tampering."),
      fail("monitoring", "مراقبة واكتشاف", "Monitoring & detection", "مفيش مراقبة، فالهجوم فضل شغال من غير ما حد يلاحظ.", "No monitoring: the attack ran unnoticed."),
    ],
    done: "الطبقات اشتغلت مع بعض والقلعة صمدت.",
    doneEn: "The layers worked together and the fortress held.",
  },
  "2:3": {
    key: "web-app",
    title: "رحلة تطبيق الويب",
    titleEn: "The Web Application Journey",
    subtitle: "متصفح وواجهة وطلب HTTP وخادم وقاعدة بيانات واستجابة",
    subtitleEn: "Browser, frontend, HTTP request, server, database, response",
    layout: "pipeline",
    nodes: [
      n("browser", "screen", "المتصفح", "Browser", "مكان تشغيل الواجهة الأمامية عند المستخدم. المتصفح بيترجم أكواد HTML وCSS وJavaScript لصفحة مرئية تقدر تتفاعل معها، وبيبعت طلباتك للخادم ويعرض ردوده. هو بوابتك لتطبيق الويب، وشغله كله بيحصل على جهازك.", "Where the frontend runs, at the user. The browser translates HTML, CSS and JavaScript into a visible page you can interact with, sends your requests to the server and displays its replies. It is your gateway to the web app, and all its work happens on your device.", SKY),
      n("frontend", "layout", "الواجهة الأمامية", "Frontend", "HTML للبنية وCSS للتنسيق وJavaScript للتفاعل. الواجهة الأمامية هي اللي بتشوفه وتلمسه: HTML بيبني الهيكل، وCSS بيلوّن ويرتب، وJavaScript بيحرك ويستجيب لضغطاتك. جودتها بتحدد إذا كان التطبيق سهلًا ومريحًا ولا متعبًا في الاستخدام.", "HTML for structure, CSS for style, JavaScript for interaction. The frontend is what you see and touch: HTML builds the structure, CSS colors and arranges, and JavaScript moves and responds to your taps. Its quality decides whether the app feels easy and comfortable or tiring to use.", GOLD),
      n("http", "channel", "طلب HTTP", "HTTP request", "GET للاسترجاع وPOST للإرسال بين العميل والخادم. طلب GET بيجيب بيانات زي فتح صفحة، وPOST بيبعت بيانات زي تسجيل الدخول أو إرسال نموذج. كل طلب له عنوان وطريقة، والخادم بيرد برمز حالة يوضح النتيجة: نجاح أو خطأ.", "GET to retrieve, POST to send, between client and server. A GET request fetches data, like opening a page, while POST sends data, like logging in or submitting a form. Every request has an address and a method, and the server replies with a status code showing success or error.", TEAL),
      n("server", "server", "الخادم", "Server", "بيعالج الطلبات ومنطق التطبيق. الخادم بيستقبل الطلب، يتحقق من الصلاحيات، ينفذ منطق التطبيق، ويسأل قاعدة البيانات عند الحاجة. هو العقل الخلفي اللي المستخدم ما بيشوفوش، لكن كل نتيجة بتوصل له من صنعه.", "Processes requests and application logic. The server receives the request, checks permissions, runs the application's logic and asks the database when needed. It is the backstage brain the user never sees, yet every result reaching them is its making.", ROYAL),
      n("database", "database", "قاعدة البيانات", "Database", "بتحفظ المعلومات وترجعها عند الطلب. قاعدة البيانات بتحفظ حسابات المستخدمين ومنتجات المتجر ورسائلهم بشكل منظم يقدر الخادم يبحث فيه ويعدّله بسرعة. من غيرها، التطبيق هينسى كل حاجة أول ما تقفل الصفحة.", "Stores information and returns it on request. The database stores user accounts, store products and messages in an organized way the server can search and update quickly. Without it, the application would forget everything the moment you close the page.", EMERALD),
      n("response", "document", "الاستجابة", "Response", "بترجع برمز حالة والمحتوى المطلوب للمتصفح. الاستجابة بترجع للمتصفح برمز حالة زي 200 للنجاح أو 404 لغير الموجود، ومعها المحتوى المطلوب. المتصفح يعرضها فورًا، فتكمل دورة الطلب والاستجابة اللي بيشتغل بيها الويب كله.", "Returns with a status code and the requested content. The response returns to the browser with a status code like 200 for success or 404 for not found, carrying the requested content. The browser displays it at once, completing the request–response cycle the whole web runs on.", VIOLET),
    ],
    focusByLesson: ["server", "http", "frontend"],
    stages: [
      stage("🌐", "المتصفح يعرض", "Browser displays", "الواجهة الأمامية بتظهر للمستخدم وبتستنى تفاعله.", "The frontend appears and waits for interaction."),
      stage("📨", "طلب HTTP", "HTTP request", "المتصفح بيبعت GET أو POST للخادم.", "The browser sends GET or POST to the server."),
      stage("🖥️", "خادم وقاعدة بيانات", "Server & database", "الخادم بيعالج وبيسأل قاعدة البيانات.", "The server processes and asks the database."),
      stage("📄", "استجابة وعرض", "Response & display", "الاستجابة بترجع وتتعرض في المتصفح.", "The response returns and renders in the browser."),
    ],
    controls: [
      warn("validrequest", "طلب صحيح الصياغة", "Well-formed request", "الطلب فيه أخطاء، فالاستجابة رجعت ناقصة أو برمز خطأ.", "The request had errors, so the response came back incomplete."),
      fail("serverup", "الخادم متاح", "Server available", "الخادم واقع، فالطلب ما اتلبّاش والتطبيق وقف.", "The server is down, so the application stopped."),
    ],
    done: "اكتملت دورة الطلب والاستجابة في تطبيق الويب.",
    doneEn: "The web app's request–response cycle completed.",
  },
  "2:4": {
    key: "web-design",
    title: "استوديو تصميم الويب",
    titleEn: "The Web Design Studio",
    subtitle: "وسائط وتجربة مستخدم وتقييم وتحسين تكراري ما بيوقفش",
    subtitleEn: "Media, user experience, evaluation and endless iterative improvement",
    layout: "arc",
    nodes: [
      n("user", "person", "المستخدم وهدفه", "User & goal", "تجربة المستخدم بتبدأ من هدف الزائر. التصميم الجيد بيبدأ من سؤال: الزائر جاي يعمل إيه؟ يشتري، يتعلم، ولا يسجل؟ كل قرار في الصفحة بعد كده بيخدم الهدف ده ويقصّر الطريق إليه.", "User experience starts from the visitor's goal. Good design starts with one question: what did the visitor come to do — buy, learn or register? Every decision on the page after that serves this goal and shortens the path to it.", GOLD),
      n("media", "media", "أنواع الوسائط", "Media types", "لكل وسيط قوة وحدود: نص وصورة وصوت وفيديو. النص للشرح الدقيق، والصورة للإحساس السريع، والفيديو للحركة والخطوات، والصوت لمن لا يستطيع القراءة الآن. الإفراط في أي وسيط بيبطئ الصفحة ويشتت الزائر بدل ما يساعده.", "Each medium has strengths and limits: text, image, audio, video. Text explains precisely, images give instant feeling, video shows movement and steps, and audio serves whoever cannot read right now. Overusing any medium slows the page and distracts the visitor instead of helping.", VIOLET),
      n("layout", "layout", "تنظيم المعلومات", "Information layout", "المحتوى مترتب بحيث الهدف يتلقى بسرعة. تنظيم المعلومات يعني الأهم يظهر أولًا، والعناوين واضحة، والمساحات البيضاء بتدي العين راحة. الزائر لازم يلاقي هدفه في ثوانٍ، وإلا هيقفل الصفحة ويمشي لغيرها.", "Content arranged so the goal is found fast. Organizing information means the most important appears first, headings are clear, and white space rests the eye. The visitor must find their goal in seconds, or they will close the page and go elsewhere.", SKY),
      n("ux", "screen", "تجربة المستخدم", "User experience", "رحلة سهلة من أول ضغطة لحد إتمام الهدف. تجربة المستخدم هي إحساس الزائر من أول ضغطة لحد إتمام هدفه: هل الطريق واضح؟ هل الأزرار مفهومة؟ هل فيه خطوات زيادة؟ التجربة السهلة بتخلي الزائر يرجع ويوصي بالموقع لغيره.", "An easy journey from first tap to goal completion. User experience is the visitor's feeling from first tap to goal completion: is the path clear, are buttons understandable, are there extra steps? An easy experience brings visitors back and makes them recommend the site.", EMERALD),
      n("evaluation", "chart", "تقييم الموقع", "Site evaluation", "محتوى وتصميم وقابلية استخدام وأداء. التقييم بيراجع دقة المحتوى وجاذبية التصميم وسهولة الاستخدام وسرعة التحميل على أجهزة مختلفة. نتيجته قائمة واضحة بنقاط القوة والعيوب اللي محتاجة إصلاح قبل ما تكبر المشكلة.", "Content, design, usability and performance. Evaluation reviews content accuracy, design appeal, ease of use and loading speed on different devices. Its result is a clear list of strengths and flaws needing repair before the problem grows.", TEAL),
      n("iteration", "loop", "التحسين التكراري", "Iterative improvement", "تصميم واختبار وتعديل بناء على ملاحظات المستخدمين. التحسين التكراري دورة ما بتخلصش: صمّم، اختبر مع مستخدمين حقيقيين، اسمع ملاحظاتهم، عدّل، وكرر. كل دورة بتقرّب الموقع من احتياج زواره الفعلي بدل تخمين المصمم.", "Design, test and adjust from user feedback. Iterative improvement is a cycle that never ends: design, test with real users, hear their feedback, adjust, and repeat. Each cycle brings the site closer to its visitors' real needs instead of the designer's guesses.", CORAL),
    ],
    focusByLesson: ["media", "ux", "evaluation", "iteration"],
    stages: [
      stage("🎯", "هدف المستخدم", "User goal", "بنحدد الزائر عاوز يوصل لإيه بالظبط.", "We define exactly what the visitor wants to reach."),
      stage("🎨", "وسائط وتخطيط", "Media & layout", "بنختار الوسيط المناسب ونرتب المعلومات.", "We choose the right media and arrange the information."),
      stage("🧪", "اختبار مع مستخدمين", "Test with users", "مستخدمين حقيقيين بيجربوا وبيقولوا ملاحظاتهم.", "Real users try it and give feedback."),
      stage("🔁", "تقييم وتحسين", "Evaluate & improve", "بنقيم ونحسّن، وبعدين نعيد الدورة.", "We evaluate, improve, and repeat the cycle."),
    ],
    controls: [
      warn("hierarchy", "تسلسل بصري واضح", "Clear visual hierarchy", "التسلسل ملخبط، فالزائر تاه قبل ما يوصل لهدفه.", "The hierarchy was confusing, so visitors got lost."),
      fail("usertesting", "اختبار مستخدمين", "User testing", "من غير اختبار، عيوب التجربة فضلت مخفية لحد ما الزوار مشيوا.", "Without testing, experience flaws stayed hidden until visitors left."),
    ],
    done: "الموقع اتحسّن بدورة تقييم وتكرار حقيقية.",
    doneEn: "The site improved through a real evaluation cycle.",
  },
  "2:5": {
    key: "data-collection",
    title: "خط تنقية البيانات",
    titleEn: "The Data Cleaning Pipeline",
    subtitle: "مصادر وجمع وتنقية وتحويل وبيانات مفتوحة عبر API",
    subtitleEn: "Sources, collection, cleaning, transformation and open data via API",
    layout: "pipeline",
    nodes: [
      n("sources", "web", "مصادر البيانات", "Data sources", "استبيانات وحساسات وأنظمة وبيانات مفتوحة. المصدر ممكن يكون استبيانًا أو حساسات أو سجلات أنظمة أو بيانات حكومية مفتوحة، ولكل مصدر دقته وحدوده. اختيار مصدر موثوق ومناسب للسؤال هو أول ضمان لنتائج تتصدق.", "Surveys, sensors, systems and open data. A source may be a survey, sensors, system records or open government data, each with its own accuracy and limits. Choosing a trusted source that fits the question is the first guarantee of believable results.", SKY),
      n("collect", "data", "الجمع", "Collection", "تجميع البيانات الخام من مصادرها الموثوقة. الجمع المنظم بيحدد من الأول: هنقيس إيه، ومن مين، وبأي أداة، وكل قد إيه؟ التخطيط ده بيمنع فوضى البيانات وبيخلي المقارنة بين الفترات والمجموعات ممكنة وعدالة.", "Gathering raw data from trusted sources. Organized collection decides upfront: what will we measure, from whom, with which tool, and how often? This planning prevents data chaos and makes fair comparison across periods and groups possible.", GOLD),
      n("clean", "process", "التنقية", "Cleaning", "قيم ناقصة ومكررة وشاذة لازم تتعالج الأول. التنقية بتعالج القيم الناقصة والمكررة والشاذة وأخطاء الصيغ، زي تاريخ مكتوب بطريقتين مختلفتين. بيانات قذرة تدخل التحليل تطلع نتائج قذرة، مهما كانت النماذج متقدمة.", "Missing, duplicate and outlier values must be handled first. Cleaning handles missing, duplicate and outlier values and format errors, like a date written two different ways. Dirty data entering analysis produces dirty results, however advanced the models are.", EMERALD),
      n("transform", "layout", "التحويل", "Transformation", "صيغة موحدة قابلة للتحليل والمقارنة. التحويل بيوحّد الوحدات والصيغ، وبيحسب قيمًا مشتقة زي المتوسطات والنسب، وبيعبد ترتيب البيانات لشكل يناسب التحليل. بعده تبقى البيانات جاهزة للمقارنة والرسم وبناء النماذج.", "A unified format ready for analysis and comparison. Transformation unifies units and formats, computes derived values like averages and ratios, and reshapes data to suit analysis. After it, the data is ready for comparison, charting and model building.", VIOLET),
      n("api", "api", "واجهة API", "API", "نافذة رسمية منظمة لطلب البيانات من أنظمة تانية. واجهة API بتخلي برنامجك يطلب بيانات الطقس أو الخرائط أو الأسعار من نظام تاني بقواعد واضحة ومفاتيح وصول. بدل نسخ البيانات يدويًا، بتوصلك محدثة تلقائيًا كل ما تطلبها.", "An official, organized window to request data from other systems. An API lets your program request weather, maps or prices from another system under clear rules and access keys. Instead of copying data by hand, it reaches you updated automatically whenever you ask.", TEAL),
      n("open", "document", "البيانات المفتوحة", "Open data", "بيانات متاحة للجميع لإعادة الاستخدام. البيانات المفتوحة بتنشرها جهات حكومية ومؤسسات عشان الباحثون والمطورون والمواطنون يعيدوا استخدامها في تطبيقات ودراسات جديدة. قيمتها بتزيد كل ما زاد عدد اللي بيبنوا عليها.", "Data available to everyone for reuse. Open data is published by governments and institutions so researchers, developers and citizens can reuse it in new applications and studies. Its value grows with every person who builds on it.", CORAL),
    ],
    focusByLesson: ["clean", "api"],
    stages: [
      stage("🌐", "مصادر موثوقة", "Trusted sources", "بنجمع من مصادر معروفة وموثوقة.", "We collect from known, trusted sources."),
      stage("🧺", "جمع خام", "Raw collection", "البيانات وصلت خام وفيها أخطاء وتكرار.", "Data arrived raw, with errors and duplicates."),
      stage("🧹", "تنقية وتحويل", "Clean & transform", "بننقي ونحوّل لصيغة موحدة قابلة للتحليل.", "We clean and transform into a unified analyzable format."),
      stage("🔌", "مشاركة عبر API", "Share via API", "البيانات النظيفة متاحة لأنظمة تانية عبر API.", "Clean data is available to other systems via API."),
    ],
    controls: [
      warn("cleaning", "تنقية البيانات", "Clean the data", "بيانات قذرة دخلت التحليل، فالنتائج بقت مضللة.", "Dirty data entered analysis, making results misleading."),
      fail("reliable", "مصدر موثوق", "Reliable source", "المصدر غير موثوق، فكل اللي اتبنى عليه وقع.", "The source was unreliable, so everything built on it fell."),
    ],
    done: "البيانات بقت نظيفة ومتاحة عبر API.",
    doneEn: "The data is clean and available via API.",
  },
  "2:6": {
    key: "analysis-comm",
    title: "من العينة إلى القرار",
    titleEn: "From Sample to Decision",
    subtitle: "استدلال إحصائي وانحدار وتمثيل مرئي صادق يوصل الرسالة",
    subtitleEn: "Statistical inference, regression and honest visualization",
    layout: "pipeline",
    nodes: [
      n("population", "city", "المجتمع الكلي", "Population", "كل الأفراد أو الحالات اللي عاوزين نفهمها. المجتمع الكلي ممكن يكون كل طلاب مدرسة أو كل سكان مدينة، وقياسه كله غالبًا غالي وبطيء أو مستحيل. عشان كده بنلجأ لعينة ممثلة ونستدل منها على المجتمع كله.", "Everyone or everything we want to understand. The population might be all students in a school or all residents of a city, and measuring it entirely is usually costly, slow or impossible. That is why we take a representative sample and infer the whole from it.", ROYAL),
      n("sample", "sample", "العينة", "Sample", "جزء ممثل بنقيسه بدل المجتمع كله. العينة الجيدة بتمثل المجتمع بتنوعه الحقيقي: أعمار وأماكن وفئات بنسب قريبة من الواقع. عينة متحيزة، زي سؤال أصدقائك بس، هتديك صورة مشوهة مهما كبر عددها.", "A representative part we measure instead of the whole. A good sample mirrors the population's real diversity: ages, places and groups in proportions close to reality. A biased sample, like asking only your friends, gives a distorted picture however large it is.", GOLD),
      n("inference", "process", "الاستدلال الإحصائي", "Statistical inference", "تعميم نتيجة العينة بهامش خطأ ودرجة ثقة محسوبة. الاستدلال بيعمم نتيجة العينة على المجتمع مع هامش خطأ معلن ودرجة ثقة محسوبة، زي استطلاعات الرأي قبل الانتخابات. النتيجة مش يقينًا مطلقًا، لكنها تقدير علمي بحدود واضحة.", "Generalizing the sample result with a known margin of error. Inference generalizes the sample result to the population with a declared margin of error and a calculated confidence level, like opinion polls before elections. It is not absolute certainty, but a scientific estimate with clear bounds.", SKY),
      n("regression", "regression", "تحليل الانحدار", "Regression analysis", "نموذج رياضي للعلاقة بين متغيرات بهدف التنبؤ، ويُقيَّم بخطئه. الانحدار بيرسم خطًا يلخص العلاقة بين متغيرين، زي ساعات المذاكرة والدرجة، وبيه نتنبأ بقيم جديدة. لكنه بيقيس الارتباط لا السببية، وجودته بتتقاس بحجم خطأ تنبؤاته.", "A mathematical model of relationships for prediction, judged by its error. Regression draws a line summarizing the relationship between two variables, like study hours and grade, and lets us predict new values. But it measures correlation, not causation, and its quality is judged by its prediction error.", VIOLET),
      n("chart", "chart", "التمثيل المرئي", "Visualization", "رسم صادق وواضح ما يضلّلش بالمقاييس. الرسم الصادق بيبدأ محوره من الصفر غالبًا، وبيسمي وحداته بوضوح، وما بيضخمش فروقًا صغيرة بمقاييس مضللة. هدفه إن القارئ يفهم الحقيقة بسرعة، مش ينبهر بشكل مبالغ فيه.", "An honest, clear chart that does not mislead with scales. An honest chart usually starts its axis at zero, labels its units clearly, and does not inflate small differences with misleading scales. Its goal is that the reader grasps the truth fast, not that they marvel at an exaggerated shape.", EMERALD),
      n("decision", "check", "التواصل والقرار", "Communication & decision", "عرض النتيجة للجمهور بشكل يفهمه ويقرر على أساسه. التواصل الجيد بيقدم النتيجة بلغة الجمهور وبأمثلة قريبة منه، مع ذكر حدودها ودرجة الثقة فيها. تحليل ممتاز ما وصلش لصانع القرار بوضوح، كأنه لم يحدث أصلًا.", "Presenting results so the audience understands and decides. Good communication presents the result in the audience's language with examples close to them, stating its limits and confidence. An excellent analysis that never reaches the decision-maker clearly might as well not have happened.", TEAL),
    ],
    focusByLesson: ["inference", "regression", "chart"],
    stages: [
      stage("🏙️", "مجتمع وعينة", "Population & sample", "بنختار عينة ممثلة من المجتمع الكلي.", "We choose a representative sample from the population."),
      stage("📐", "استدلال ونموذج", "Inference & model", "بنستدل ونبني نموذج انحدار للتنبؤ.", "We infer and build a regression model to predict."),
      stage("📊", "رسم صادق", "Honest chart", "بنعرض النتيجة برسم واضح ومقاييس صادقة.", "We present results with a clear chart and honest scales."),
      stage("🎯", "قرار وتواصل", "Decision & communication", "الجمهور فهم وقرر على أساس الدليل.", "The audience understood and decided from evidence."),
    ],
    controls: [
      warn("representative", "عينة ممثلة", "Representative sample", "العينة متحيزة، فالاستدلال على المجتمع كله بقى غلط.", "A biased sample made inference about the whole population wrong."),
      fail("honestscale", "مقاييس رسم صادقة", "Honest chart scales", "مقاييس مضللة خلّت الجمهور يفهم عكس الحقيقة.", "Misleading scales made the audience understand the opposite of truth."),
    ],
    done: "من عينة صغيرة وصلنا لقرار موثوق ومتواصل بوضوح.",
    doneEn: "From a small sample we reached a trustworthy, clearly communicated decision.",
  },
  "2:7": {
    key: "machine-learning",
    title: "شبكة التعلم العميق",
    titleEn: "The Deep Learning Network",
    subtitle: "تدريب واختبار منفصل وطبقات عصبية ونماذج لغة تتنبأ بالكلمة الجاية",
    subtitleEn: "Separate training and testing, neural layers and language models",
    layout: "neural",
    nodes: [
      n("training", "data", "بيانات التدريب", "Training data", "أمثلة مصنفة بيتعلم منها النموذج القواعد بنفسه. بيانات التدريب أمثلة مصنفة: صور مكتوب عليها «قطة» أو «كلب»، ومنها يستخرج النموذج القواعد بنفسه بدل ما نكتبها له. كمية البيانات وجودتها وتنوعها هي وقود التعلم الحقيقي.", "Labeled examples the model learns rules from by itself. Training data is labeled examples — images marked cat or dog — from which the model extracts the rules itself instead of us writing them. The data's quantity, quality and diversity are the real fuel of learning.", SKY),
      n("features", "process", "الملامح والأنماط", "Features & patterns", "النموذج بيستخرج ملامح متدرجة من البيانات. الملامح هي الصفات اللي بتميز مثالًا عن غيره: حواف الصورة وألوانها، أو طول الكلمات وتكرارها في النص. الشبكات العميقة بتتعلم ملامح متدرجة، من البسيط للأكثر تجريدًا طبقة بعد طبقة.", "The model extracts graded features from the data. Features are the traits distinguishing one example from another: an image's edges and colors, or word length and frequency in text. Deep networks learn graded features, from simple to more abstract, layer after layer.", GOLD),
      n("neural", "ai", "الشبكة العصبية", "Neural network", "طبقات وحدات حسابية بسيطة، وكلما تعمّقت سُمّي التعلم عميقًا. كل وحدة في الشبكة بتحسب مجموعًا موزونًا لمدخلاتها وتمرره لدالة بسيطة، وملايين الوحدات معًا بتصنع قدرة مذهلة على التعرف والتنبؤ. التدريب بيعدّل الأوزان تدريجيًا كل ما أخطأ النموذج.", "Layers of simple computing units; deeper means deep learning. Each unit in the network computes a weighted sum of its inputs and passes it through a simple function, and millions of units together create remarkable recognition and prediction power. Training gradually adjusts the weights whenever the model errs.", VIOLET),
      n("test", "check", "بيانات الاختبار", "Test data", "أمثلة لم يرها النموذج، لقياس تعميمه الحقيقي. بيانات الاختبار لازم تكون منفصلة تمامًا عن التدريب، وإلا النموذج هيكون بيجاوب من ذاكرته لا من فهمه. نتيجة الاختبار الصادقة هي اللي بتقول هيشتغل إزاي على بيانات جديدة في الواقع.", "Examples the model never saw, measuring true generalization. Test data must be completely separate from training, or the model would answer from memory, not understanding. The honest test result is what tells how it will perform on new data in the real world.", EMERALD),
      n("llm", "prompt", "نموذج اللغة الكبير", "Large language model", "شبكة عميقة مدرّبة على نصوص هائلة تتنبأ بالكلمة التالية. نموذج اللغة الكبير اتدرب على نصوص هائلة ليتعلم أنماط اللغة ويتنبأ بالكلمة التالية، ومن التنبؤ ده بيولّد إجابات ومقالات وكودًا. لكنه قد يختلق حقائق بثقة، فمراجعة الإنسان لازمة دائمًا.", "A deep network trained on huge text, predicting the next word. A large language model trained on enormous text to learn language patterns and predict the next word, and from that prediction it generates answers, articles and code. Yet it may invent facts confidently, so human review is always required.", TEAL),
      n("prediction", "screen", "التنبؤ والناتج", "Prediction & output", "تصنيف أو تنبؤ أو نص مولّد يراجعه الإنسان. الناتج ممكن يكون تصنيف صورة أو تنبؤًا بسعر أو نصًا مولدًا، وكلها احتمالات لا حقائق مؤكدة. الإنسان بيراجع الناتج وبيتحمل قرار الاعتماد عليه، خصوصًا في الأمور المصيرية.", "A classification, prediction or generated text for human review. The output may be an image classification, a price prediction or generated text — all probabilities, not certain facts. The human reviews the output and bears the decision to rely on it, especially in critical matters.", CORAL),
    ],
    focusByLesson: ["training", "neural", "llm"],
    stages: [
      stage("📚", "بيانات تدريب", "Training data", "النموذج بيتعلم من أمثلة مصنفة كتير.", "The model learns from many labeled examples."),
      stage("🧠", "طبقات عصبية", "Neural layers", "الطبقات بتستخرج ملامح أدق طبقة ورا طبقة.", "Layers extract finer features, layer after layer."),
      stage("🧪", "اختبار منفصل", "Separate test", "بنختبر على بيانات ما شافهاش قبل كده.", "We test on data it has never seen."),
      stage("🔮", "تنبؤ موثوق", "Trustworthy prediction", "النموذج بيتنبأ أو يولّد، والإنسان بيراجع.", "The model predicts or generates; the human reviews."),
    ],
    controls: [
      warn("separatetest", "اختبار منفصل عن التدريب", "Separate test set", "اختبرنا على نفس بيانات التدريب، فالنتيجة متفائلة وكاذبة.", "Testing on training data gave an optimistic, false result."),
      fail("enoughdata", "بيانات كافية وجيّدة", "Enough quality data", "البيانات قليلة أو رديئة، فالنموذج ما اتعلمش نمط حقيقي.", "Too little or poor data: the model learned no real pattern."),
    ],
    done: "النموذج اتدرب واتختبر بصدق وطلّع تنبؤ يتراجع.",
    doneEn: "The model trained, was honestly tested, and produced a reviewable prediction.",
  },
};

export function labModelFor(unit: Unit): LabModel {
  return MODELS[`${unit.grade}:${unit.orderIdx}`] ?? MODELS["1:8"]!;
}

export interface LessonLabBinding {
  unit: Unit;
  lessonIdx: number; // 0-based part inside the unit
  lesson: Unit["lessons"][number] | undefined;
  model: LabModel;
  focusNode: LabNode;
}

/* The lab model OF THE CURRENT LESSON itself (Mai, 2026-12-11):
   not one general model for the whole unit. Each lesson gets its
   own model — its own title (the lesson's book title), its own
   subtitle (the lesson summary), and only the components that
   belong to THIS lesson (the lesson's focus component plus the
   catalog components whose labels/definitions match this lesson's
   title and summary), with simulation stages built from those
   same lesson components. Moving to the next lesson rebuilds the
   model around that lesson. Component definitions stay the
   book-based catalog definitions (≥2 lines each). */
const LAB_STOP = new Set(["في", "من", "إلى", "على", "أن", "إن", "ما", "لا", "هو", "هي", "مع", "عن", "بعد", "قبل", "عند", "لدى", "بين", "غير", "كل", "أي", "the", "and", "for", "with", "that", "this", "from"]);
function labTokens(s: string): Set<string> {
  return new Set(
    s.replace(/[ً-ٰٟ]/g, "").replace(/[إأآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي")
      .toLowerCase().split(/[^\p{L}\p{N}]+/u)
      .filter((t) => t.length >= 3 && !LAB_STOP.has(t)),
  );
}
const SHAPE_ICON: Record<string, string> = {
  data: "🗂️", media: "🎞️", process: "⚙️", shield: "🛡️", person: "🧑", document: "📄",
  lock: "🔐", city: "🏙️", phone: "📱", channel: "📡", wave: "🌊", bits: "🔢", byte: "🧮",
  cpu: "🖥️", ram: "💾", storage: "🗄️", screen: "🖵", keyboard: "⌨️", router: "📶",
  server: "🖧", dns: "🧭", database: "🛢️", chart: "📊", queue: "🧾", code: "💻",
  loop: "🔁", ai: "🧠", prompt: "💬", check: "✅", web: "🌐", layout: "🧩", api: "🔌",
  sample: "🎲", regression: "📈", orb: "🔮",
};

export function lessonModelFor(unit: Unit, lessonIdx: number): { model: LabModel; focusNode: LabNode; idx: number } {
  const base = labModelFor(unit);
  const idx = Math.max(0, Math.min(lessonIdx, Math.max(0, unit.lessons.length - 1)));
  const lesson = unit.lessons[idx];
  const focusKey = base.focusByLesson[idx] ?? base.focusByLesson[base.focusByLesson.length - 1];
  const focusNode = base.nodes.find((x) => x.key === focusKey) ?? base.nodes[0]!;
  if (!lesson) return { model: base, focusNode, idx };
  const lessonTokens = labTokens(`${lesson.title} ${lesson.summary}`);
  // A later lesson's focus component never enters this lesson's
  // model (Mai, 2026-12-12) — no locked-lesson reveal by fill-in.
  const futureFocusKeys = new Set(base.focusByLesson.slice(idx + 1).filter((k) => k !== focusNode.key));
  const scored = base.nodes.filter((node) => !futureFocusKeys.has(node.key)).map((node, order) => {
    const nodeTokens = labTokens(`${node.label} ${node.labelEn} ${node.desc}`);
    let score = 0;
    nodeTokens.forEach((t) => { if (lessonTokens.has(t)) score += 1; });
    if (node.key === focusNode.key) score += 100;
    return { node, order, score };
  });
  const ranked = [...scored].sort((a, b) => b.score - a.score || a.order - b.order);
  const chosen = new Set<string>([focusNode.key]);
  for (const r of ranked) {
    if (chosen.size >= 5) break;
    if (r.score > 0) chosen.add(r.node.key);
  }
  /* Never a one-component model: fill from the components nearest
     the focus in the book's order, still inside this unit's topic. */
  const focusOrder = scored.find((s) => s.node.key === focusNode.key)?.order ?? 0;
  for (const r of [...scored].sort((a, b) => Math.abs(a.order - focusOrder) - Math.abs(b.order - focusOrder))) {
    if (chosen.size >= 4) break;
    chosen.add(r.node.key);
  }
  const nodes = base.nodes.filter((node) => chosen.has(node.key) && !futureFocusKeys.has(node.key));
  const firstSentence = (s: string) => (s.split(/(?<=[.!؟?])\s+/)[0] ?? s).trim();
  // Simulation controls belong to THIS lesson too: a base control
  // naming a later lesson's focus component is replaced by a
  // control built from this lesson's own components.
  const futureLabels = base.nodes.filter((node) => futureFocusKeys.has(node.key)).flatMap((node) => [node.label, node.labelEn]);
  const controlFor = (node: LabNode, key: string, failStep?: number): LabControl => ({
    key,
    label: `تشغيل «${node.label}»`,
    labelEn: `Run “${node.labelEn}”`,
    effect: failStep === undefined ? "warn" : "fail",
    failStep,
    offNote: `من غير «${node.label}» رحلة الدرس بتقف: ${firstSentence(node.desc)}`,
    offNoteEn: `Without “${node.labelEn}” the lesson journey stops: ${firstSentence(node.descEn)}`,
  });
  const controls = base.controls.map((control, i) => {
    const mentionsFuture = futureLabels.some((label) => label && (`${control.label} ${control.offNote}`.includes(label) || `${control.labelEn} ${control.offNoteEn}`.includes(label)));
    if (!mentionsFuture) return control;
    const node = nodes[Math.min(i + 1, nodes.length - 1)] ?? focusNode;
    return controlFor(node, control.key, control.failStep);
  }) as [LabControl, LabControl];
  const stages: LabStage[] = nodes.slice(0, 4).map((node) => stage(
    SHAPE_ICON[node.shape] ?? "🧩", node.label, node.labelEn,
    firstSentence(node.desc), firstSentence(node.descEn),
  ));
  const asciiTitle = /^[\x00-\x7F\s]+$/.test(lesson.title);
  const model: LabModel = {
    ...base,
    key: `${base.key}-lesson-${idx + 1}`,
    title: lesson.title,
    titleEn: asciiTitle ? lesson.title : base.titleEn,
    subtitle: lesson.summary,
    subtitleEn: asciiTitle ? lesson.summary : base.subtitleEn,
    nodes,
    controls,
    stages: stages.length >= 2 ? stages : base.stages,
    done: `خلصت عملية درس «${lesson.title}» — كل العناصر عدّت بمراحلها.`,
    doneEn: `You ran the whole process of «${asciiTitle ? lesson.title : base.titleEn}» — every element passed through its stages.`,
  };
  return { model, focusNode, idx };
}

export function bindingFor(unit: Unit, lessonIdx: number): LessonLabBinding {
  const { model, focusNode, idx } = lessonModelFor(unit, lessonIdx);
  return { unit, lessonIdx: idx, lesson: unit.lessons[idx], model, focusNode };
}

export interface AccessibleLesson {
  unit: Unit;
  unitIndex: number;
  lessonIdx: number; // 0-based frontier part inside the unit
  /** The dashboard already shows the NEXT lesson, but its explanation
      is still locked (homework / gate / session time) — the lab and
      simulation stay on the finished lesson until it truly opens. */
  nextLessonLocked: boolean;
  /** True only when the frontier lesson itself is still locked and
      there is no completed lesson before it to fall back to (a brand
      new student before his first session): the returned lesson is
      NOT open yet, so episode/audio panels must show the lock
      instead of trying to load it (button audit 2026-12-19). */
  locked: boolean;
  allDone: boolean;
}

/* The one lesson the lab/simulation may open on (one lesson per
   session, Mai 2026-12-12): the frontier lesson when it is truly
   open (begun, or today's session lesson with the previous
   homework submitted); while the frontier lesson is locked
   (homework / gate / session time) the lab stays on the last
   completed lesson before it. */
export function accessibleLesson(data: Bootstrap, units: Unit[]): AccessibleLesson | null {
  if (units.length === 0) return null;
  const frontier = frontierLessonClient(data, units);
  if (!frontier) return null;
  if (frontier.allDone) {
    return { unit: frontier.unit, unitIndex: frontier.unitIndex, lessonIdx: frontier.lessonIdx - 1, nextLessonLocked: false, locked: false, allDone: true };
  }
  const begun = data.partChecks.some((x) => x.unitId === frontier.unit.id && x.lessonIdx === frontier.lessonIdx);
  const locked = !frontier.gatePending && !begun && (
    Boolean(pendingHomeworkLesson(data, units, frontier.unit.id, frontier.lessonIdx))
    || !isSessionLessonOpen(data, units, frontier.unit.id, frontier.lessonIdx)
  );
  if (!locked) {
    return { unit: frontier.unit, unitIndex: frontier.unitIndex, lessonIdx: frontier.lessonIdx - 1, nextLessonLocked: false, locked: false, allDone: false };
  }
  const chain = chainLessons(units);
  const pos = chain.findIndex((p) => p.unit.id === frontier.unit.id && p.lessonIdx === frontier.lessonIdx);
  const prev = pos > 0 ? chain[pos - 1] : undefined;
  if (!prev) {
    return { unit: frontier.unit, unitIndex: frontier.unitIndex, lessonIdx: frontier.lessonIdx - 1, nextLessonLocked: true, locked: true, allDone: false };
  }
  return { unit: prev.unit, unitIndex: prev.unitIndex, lessonIdx: prev.lessonIdx - 1, nextLessonLocked: true, locked: false, allDone: false };
}

/* Strict mastery lock for models/scenarios: a lesson is reachable only
   at or before the accessible frontier in the book's order. A stray
   completed row deep in the chain never unlocks its model early, and
   future parts inside the current unit stay locked until the part
   before them is passed. */
export function lessonAccessible(
  data: Bootstrap, units: Unit[], unitIndex: number, lessonIdx: number,
): boolean {
  const acc = accessibleLesson(data, units);
  if (!acc) return false;
  if (unitIndex < acc.unitIndex) return true;
  if (unitIndex > acc.unitIndex) return false;
  return lessonIdx <= acc.lessonIdx;
}
