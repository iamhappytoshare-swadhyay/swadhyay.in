export const ADMIN_NAV_GROUPS = [
  {
    id: 'overview',
    label: 'Overview',
    items: [
      { id: 'dashboard', label: 'Dashboard', icon: 'LayoutDashboard', description: 'Live website metrics, content growth, and quick actions.' },
      { id: 'users', label: 'Users', icon: 'Users', description: 'Inspect registered learners, quiz participation, and account status.' },
    ],
  },
  {
    id: 'content',
    label: 'Blogger CMS',
    items: [
      { id: 'posts', label: 'Posts', icon: 'FileText', description: 'Create, schedule, edit, and publish articles with Blogger-style rich text.' },
      { id: 'pages', label: 'Pages', icon: 'Compass', description: 'Manage website title-bar main menu items and their page content in one place.' },
      { id: 'categories', label: 'Study Categories', icon: 'FolderTree', description: 'Manage study categories, sidebar display order, icons, and tags.' },
      { id: 'media', label: 'Media Library', icon: 'Image', description: 'Manage PDFs, images, and documents stored on Cloudflare R2.' },
      { id: 'comments', label: 'Comments', icon: 'MessageSquare', description: 'Approve, reject, reply to, or flag reader comments.' },
    ],
  },
  {
    id: 'education',
    label: 'Education',
    items: [
      { id: 'ncert', label: 'NCERT', icon: 'BookOpen', description: 'Manage NCERT quizzes for Geography (11/12) and History (12.1, 12.2, 12.3).' },
      { id: 'ncert_books', label: 'NCERT Books', icon: 'BookOpen', description: 'Manage NCERT Books quizzes by Class (6–12) and subject.' },
      { id: 'pyq', label: 'PYQ / Previous Year Questions', icon: 'ClipboardList', description: 'Manage previous year papers, answer keys, and solutions.' },
      { id: 'notes', label: 'Notes & Study Materials', icon: 'NotebookPen', description: 'Publish subject notes, thumbnails, and downloadable study packs.' },
      { id: 'quizzes', label: 'Quizzes', icon: 'HelpCircle', description: 'Manage quizzes, question banks, negative marking, and results.' },
      { id: 'practice', label: 'Practice', icon: 'HelpCircle', description: 'Manage practice sets, question banks, negative marking, and results.' },
      { id: 'current_affairs', label: 'समसामयिकी', icon: 'Newspaper', description: 'Manage current affairs quizzes, 1-liners, and PDFs without categories.' },
      { id: 'current_affairs_updates', label: 'समसामयिकी अपडेट अलर्ट', icon: 'AlertTriangle', description: 'Gemini / Groq AI द्वारा /page/current-aff की पुरानी प्रविष्टियों के लिए Updation Required अलर्ट।' },
      { id: 'exam_rss_feed', label: 'परीक्षा न्यूज़ RSS', icon: 'Rss', description: '0 API क्रेडिट में देश-विदेश की परीक्षा-उपयोगी ताज़ा खबरों व सरकारी विज्ञप्तियों का लाइव RSS फ़ीड।' },
      { id: 'exam_dates', label: 'Exam Dates & Timer', icon: 'Clock', description: 'Manage exam apply dates, last dates, exam dates, and live countdown cards.' },
      { id: 'reports', label: 'Question Reports', icon: 'AlertTriangle', description: 'Review reported question errors, student descriptions, and attachments.' },
    ],
  },
  {
    id: 'growth',
    label: 'Growth & Site',
    items: [
      { id: 'leaderboard', label: 'Leaderboard', icon: 'Trophy', description: 'View global & quiz-wise leaderboards and edit participant names.' },
      { id: 'notifications', label: 'Notifications', icon: 'Bell', description: 'Compose, schedule, and dispatch user notifications.' },
      { id: 'analytics', label: 'Analytics', icon: 'BarChart3', description: 'Track real quiz attempts, downloads, and content engagement.' },
      { id: 'seo', label: 'SEO Manager', icon: 'SearchCheck', description: 'Configure meta tags, canonical URLs, sitemap.xml, and robots.txt.' },
      { id: 'ads', label: 'Advertisement Manager', icon: 'Megaphone', description: 'Configure header, sidebar, in-article, and footer ad slots.' },
    ],
  },
  {
    id: 'system',
    label: 'System',
    items: [
      { id: 'settings', label: 'Website Settings', icon: 'Settings', description: 'Control branding, links, default theme/language, and maintenance mode.' },
      { id: 'permissions', label: 'Admin Users & Permissions', icon: 'ShieldCheck', description: 'Assign Super Admin, Admin, Editor, and Author access.', superAdminOnly: true },
      { id: 'logs', label: 'Backup & Activity Logs', icon: 'History', description: 'Audit administrative actions and export database backups.' },
    ],
  },
]

export const ADMIN_SECTIONS = ADMIN_NAV_GROUPS.flatMap((group) => group.items)

export const ADMIN_SECTION_IDS = ADMIN_SECTIONS.map((item) => item.id)

export function getAdminSection(sectionId) {
  return ADMIN_SECTIONS.find((item) => item.id === sectionId) || ADMIN_SECTIONS[0]
}
