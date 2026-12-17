import { useEffect, useState } from 'react'
import { adminConfirm } from './adminDialog.jsx'
import {
  ArrowDown,
  ArrowUp,
  Check,
  Edit3,
  Eye,
  EyeOff,
  FolderPlus,
  FolderTree,
  Plus,
  RefreshCw,
  Sparkles,
  Tag,
  Trash2,
  X,
} from 'lucide-react'
import {
  deleteCategory,
  deleteTag,
  listCategories,
  listTags,
  reorderCategories,
  saveCategory,
  saveTag,
  seedDefaultCategories,
} from '../services/cmsService.js'
import { slugify } from '../utils/slugify.js'
import Icon from '../components/Icon.jsx'

const ICON_OPTIONS = [
  { value: 'landmark', label: 'History / Landmark (🏛️ इतिहास)' },
  { value: 'globe', label: 'Geography / Globe (🌐 भूगोल)' },
  { value: 'bulb', label: 'GK / Lightbulb (💡 सामान्य ज्ञान)' },
  { value: 'news', label: 'Current Affairs (📰 समसामयिकी)' },
  { value: 'book', label: 'General / Book (📖 अध्ययन सामग्री)' },
  { value: 'trophy', label: 'Exams / Trophy (🏆 प्रतियोगी परीक्षा)' },
  { value: 'chart', label: 'Practice / Progress (📊 अभ्यास)' },
  { value: 'bookmark', label: 'Special / Bookmark (🔖 विशेष)' },
  { value: 'file', label: 'Notes / Papers (📄 नोट्स)' },
  { value: 'help', label: 'Quiz / Questions (❓ क्विज़)' },
]

const TONE_OPTIONS = [
  { value: 'amber', label: 'Amber (केसरिया/पीला)' },
  { value: 'teal', label: 'Teal (हरा/टील)' },
  { value: 'violet', label: 'Violet (बैंगनी/पर्पल)' },
  { value: 'blue', label: 'Blue (नीला)' },
  { value: 'red', label: 'Red (लाल)' },
  { value: 'navy', label: 'Navy (गहरा नीला)' },
]

const EMPTY_CATEGORY = {
  name: '',
  slug: '',
  targetUrl: '',
  description: '',
  icon: 'book',
  tone: 'navy',
  parentId: '',
  order: 10,
  showOnPublic: true,
}

export default function CategoriesManager() {
  const [categories, setCategories] = useState([])
  const [tags, setTags] = useState([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [editingId, setEditingId] = useState(null)
  const [form, setForm] = useState(EMPTY_CATEGORY)
  const [slugTouched, setSlugTouched] = useState(false)
  const [newTagName, setNewTagName] = useState('')
  const [statusMessage, setStatusMessage] = useState('')
  const [activeTab, setActiveTab] = useState('categories') // 'categories' | 'tags'
  const [searchQuery, setSearchQuery] = useState('')

  async function loadAll() {
    setLoading(true)
    try {
      const [catList, tagList] = await Promise.all([listCategories(), listTags()])
      // If Firestore has 0 categories, auto-seed defaults so the user has History, Geography, Civics, GK ready to edit!
      if (catList.length === 0) {
        const seeded = await seedDefaultCategories()
        setCategories(seeded)
      } else {
        setCategories(catList)
      }
      setTags(tagList)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    let active = true
    Promise.all([listCategories(), listTags()])
      .then(async ([catList, tagList]) => {
        if (!active) return
        if (catList.length === 0) {
          try {
            const seeded = await seedDefaultCategories()
            if (active) setCategories(seeded)
          } catch {
            if (active) setCategories([])
          }
        } else {
          setCategories(catList)
        }
        if (active) setTags(tagList)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  function startEdit(cat) {
    setEditingId(cat.id)
    setSlugTouched(true)
    setForm({
      name: cat.name || '',
      slug: cat.slug || '',
      targetUrl: cat.targetUrl || cat.url || '',
      description: cat.description || '',
      icon: cat.icon || 'book',
      tone: cat.tone || 'navy',
      parentId: cat.parentId || '',
      order: cat.order ?? 10,
      showOnPublic: cat.showOnPublic !== false,
    })
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  function resetForm() {
    setEditingId(null)
    setSlugTouched(false)
    const nextOrder =
      categories.length > 0
        ? Math.max(...categories.map((c) => Number(c.order) || 0)) + 10
        : 10
    setForm({ ...EMPTY_CATEGORY, order: nextOrder })
  }

  async function handleSaveCategory(event) {
    event.preventDefault()
    if (!form.name.trim()) return
    setSaving(true)
    setStatusMessage('')
    try {
      await saveCategory({ id: editingId, data: form })
      resetForm()
      await loadAll()
      setStatusMessage(
        editingId
          ? 'अध्ययन श्रेणी सफलतापूर्वक अपडेट हो गई।'
          : 'नई अध्ययन श्रेणी सफलतापूर्वक जुड़ गई।',
      )
    } catch (error) {
      setStatusMessage(error?.message || 'श्रेणी सहेजने में विफल।')
    } finally {
      setSaving(false)
    }
  }

  async function handleDeleteCategory(cat) {
    if (!(await adminConfirm(`क्या आप श्रेणी "${cat.name}" को हटाना चाहते हैं?`))) return
    await deleteCategory(cat.id)
    if (editingId === cat.id) resetForm()
    await loadAll()
    setStatusMessage(`श्रेणी "${cat.name}" हटा दी गई है।`)
  }

  async function handleMoveUp(index) {
    if (index <= 0) return
    const newCategories = [...categories]
    const temp = newCategories[index - 1]
    newCategories[index - 1] = newCategories[index]
    newCategories[index] = temp
    setCategories(newCategories)
    try {
      await reorderCategories(newCategories)
      setStatusMessage('श्रेणियों का क्रम सफलतापूर्वक अपडेट हो गया।')
    } catch (err) {
      setStatusMessage(err?.message || 'क्रम अपडेट करने में विफल।')
      await loadAll()
    }
  }

  async function handleMoveDown(index) {
    if (index >= categories.length - 1) return
    const newCategories = [...categories]
    const temp = newCategories[index + 1]
    newCategories[index + 1] = newCategories[index]
    newCategories[index] = temp
    setCategories(newCategories)
    try {
      await reorderCategories(newCategories)
      setStatusMessage('श्रेणियों का क्रम सफलतापूर्वक अपडेट हो गया।')
    } catch (err) {
      setStatusMessage(err?.message || 'क्रम अपडेट करने में विफल।')
      await loadAll()
    }
  }

  async function handleToggleVisibility(cat) {
    try {
      const nextVisible = cat.showOnPublic === false
      await saveCategory({
        id: cat.id,
        data: {
          ...cat,
          showOnPublic: nextVisible,
        },
      })
      await loadAll()
      setStatusMessage(
        `श्रेणी "${cat.name}" अब साइडबार में ${nextVisible ? 'प्रदर्शित' : 'छिपी हुई'} है।`,
      )
    } catch (err) {
      setStatusMessage(err?.message || 'दृश्यता बदलने में विफल।')
    }
  }

  async function handleSeedDefaults() {
    setLoading(true)
    try {
      const list = await seedDefaultCategories()
      setCategories(list)
      setStatusMessage('डिफ़ॉल्ट अध्ययन श्रेणियाँ (History, Geography, Civics, GK) लोड हो गईं।')
    } catch (err) {
      setStatusMessage(err?.message || 'डिफ़ॉल्ट लोड करने में त्रुटि।')
    } finally {
      setLoading(false)
    }
  }

  async function handleAddTag(event) {
    event.preventDefault()
    if (!newTagName.trim()) return
    await saveTag(newTagName.trim())
    setNewTagName('')
    const tagList = await listTags()
    setTags(tagList)
    setStatusMessage('टैग सफलतापूर्वक जोड़ा गया।')
  }

  async function handleDeleteTag(tag) {
    if (!(await adminConfirm(`Delete tag "${tag.name}"?`))) return
    await deleteTag(tag.id)
    const tagList = await listTags()
    setTags(tagList)
  }

  const categoryNameById = Object.fromEntries(categories.map((c) => [c.id, c.name]))
  const filteredCategories = categories.filter((c) => {
    if (!searchQuery.trim()) return true
    const q = searchQuery.toLowerCase()
    return (
      (c.name || '').toLowerCase().includes(q) ||
      (c.slug || '').toLowerCase().includes(q) ||
      (c.description || '').toLowerCase().includes(q)
    )
  })

  return (
    <div className="study-categories-manager">
      <section className="admin-page-head">
        <div>
          <h1>Study Categories Manager (अध्ययन श्रेणियाँ)</h1>
          <p>
            वेबसाइट के बाएं साइडबार (<strong>STUDY CATEGORIES</strong>) में दिखने वाली श्रेणियों को प्रबंधित करें — नई जोड़ें, नाम बदलें, आइकन चुनें और ऊपर/नीचे क्रम (Order) बदलें।
          </p>
        </div>
        <div className="cms-head-left" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <button
            type="button"
            className={activeTab === 'categories' ? 'cms-tab-btn is-active' : 'cms-tab-btn'}
            onClick={() => setActiveTab('categories')}
          >
            <FolderTree size={14} style={{ marginRight: 5, verticalAlign: '-2px' }} />
            Study Categories ({categories.length})
          </button>
          <button
            type="button"
            className={activeTab === 'tags' ? 'cms-tab-btn is-active' : 'cms-tab-btn'}
            onClick={() => setActiveTab('tags')}
          >
            <Tag size={14} style={{ marginRight: 5, verticalAlign: '-2px' }} />
            Tags / Labels ({tags.length})
          </button>
          <button
            type="button"
            className="admin-btn-secondary"
            onClick={loadAll}
            disabled={loading}
            title="Refresh from Firestore"
          >
            <RefreshCw size={14} className={loading ? 'spin-icon' : ''} />
            <span>रिफ्रेश</span>
          </button>
        </div>
      </section>

      {statusMessage ? (
        <div className="admin-alert cmt-alert-success" role="status" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span>{statusMessage}</span>
          <button
            type="button"
            style={{ background: 'transparent', border: 0, cursor: 'pointer', color: 'inherit' }}
            onClick={() => setStatusMessage('')}
          >
            <X size={14} />
          </button>
        </div>
      ) : null}

      {activeTab === 'categories' ? (
        <>
          <div className="admin-grid-2" style={{ alignItems: 'start', marginBottom: 20 }}>
            {/* Form to Add or Edit Category */}
            <section className="admin-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <h2 style={{ margin: 0 }}>
                  {editingId ? 'श्रेणी संपादित करें (Edit Category)' : 'नई श्रेणी जोड़ें (Add Category)'}
                </h2>
                {editingId ? (
                  <button type="button" className="admin-pill-link" onClick={resetForm}>
                    <Plus size={13} /> नई जोड़ें
                  </button>
                ) : null}
              </div>

              <form className="cms-form" onSubmit={handleSaveCategory}>
                <div className="cms-field">
                  <label htmlFor="cat-name">
                    श्रेणी का नाम (Category Name) <span style={{ color: '#ef4444' }}>*</span>
                  </label>
                  <input
                    id="cat-name"
                    type="text"
                    required
                    placeholder="उदा. History, Geography, Polity, General Science"
                    value={form.name}
                    onChange={(event) => {
                      const name = event.target.value
                      setForm((prev) => ({
                        ...prev,
                        name,
                        slug: slugTouched ? prev.slug : slugify(name, 'category'),
                      }))
                    }}
                  />
                </div>

                <div className="cms-field-row">
                  <div className="cms-field">
                    <label htmlFor="cat-slug">URL स्लग (Slug)</label>
                    <input
                      id="cat-slug"
                      type="text"
                      placeholder="auto-generated-slug"
                      value={form.slug}
                      onChange={(event) => {
                        setSlugTouched(true)
                        setForm((prev) => ({ ...prev, slug: event.target.value }))
                      }}
                    />
                  </div>
                  <div className="cms-field">
                    <label htmlFor="cat-order">प्रदर्शन क्रम संख्या (Display Order)</label>
                    <input
                      id="cat-order"
                      type="number"
                      value={form.order}
                      onChange={(event) =>
                        setForm((prev) => ({ ...prev, order: Number(event.target.value || 0) }))
                      }
                      title="कम संख्या पहले दिखाई देगी (e.g. 10, 20, 30)"
                    />
                  </div>
                </div>

                <div className="cms-field">
                  <label htmlFor="cat-target-url">
                    कस्टम विजिट लिंक / URL (Custom Target URL - वैकल्पिक)
                  </label>
                  <input
                    id="cat-target-url"
                    type="text"
                    placeholder="उदा. https://example.com या /quiz या /post/slug या /page/slug"
                    value={form.targetUrl}
                    onChange={(event) =>
                      setForm((prev) => ({ ...prev, targetUrl: event.target.value }))
                    }
                  />
                  <small style={{ color: 'var(--text-muted, #64748b)', fontSize: '0.82rem', marginTop: 4, display: 'block' }}>
                    यदि यहाँ कोई लिंक पेस्ट करेंगे, तो यूज़र द्वारा इस श्रेणी के नाम पर क्लिक करने पर वह सीधे उस लिंक पर चला जाएगा। खाली छोड़ने पर डिफ़ॉल्ट <code>/category/{form.slug || 'slug'}</code> खुलेगा।
                  </small>
                </div>

                <div className="cms-field-row">
                  <div className="cms-field">
                    <label htmlFor="cat-icon">आइकन (Icon)</label>
                    <select
                      id="cat-icon"
                      value={
                        ICON_OPTIONS.some((opt) => opt.value === form.icon) ? form.icon : 'custom'
                      }
                      onChange={(event) => {
                        if (event.target.value !== 'custom') {
                          setForm((prev) => ({ ...prev, icon: event.target.value }))
                        }
                      }}
                    >
                      {ICON_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                      <option value="custom">कस्टम आइकन URL / कीवर्ड</option>
                    </select>
                  </div>

                  <div className="cms-field">
                    <label htmlFor="cat-tone">रंग शैली (Color Tone)</label>
                    <select
                      id="cat-tone"
                      value={form.tone}
                      onChange={(event) => setForm((prev) => ({ ...prev, tone: event.target.value }))}
                    >
                      {TONE_OPTIONS.map((tone) => (
                        <option key={tone.value} value={tone.value}>
                          {tone.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* If custom icon selected or typed */}
                {!ICON_OPTIONS.some((opt) => opt.value === form.icon) ? (
                  <div className="cms-field">
                    <label htmlFor="cat-icon-custom">कस्टम आइकन कीवर्ड या इमेज URL</label>
                    <input
                      id="cat-icon-custom"
                      type="text"
                      value={form.icon}
                      onChange={(event) =>
                        setForm((prev) => ({ ...prev, icon: event.target.value }))
                      }
                      placeholder="उदा. landmark, globe, bulb, news, या https://..."
                    />
                  </div>
                ) : null}

                <div className="cms-field-row">
                  <div className="cms-field">
                    <label htmlFor="cat-parent">पैरेंट श्रेणी (Parent Category - वैकल्पिक)</label>
                    <select
                      id="cat-parent"
                      value={form.parentId}
                      onChange={(event) =>
                        setForm((prev) => ({ ...prev, parentId: event.target.value }))
                      }
                    >
                      <option value="">कोई नहीं (शीर्ष स्तर / Top-level)</option>
                      {categories
                        .filter((c) => c.id !== editingId)
                        .map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                    </select>
                  </div>

                  <div className="cms-field" style={{ justifyContent: 'center' }}>
                    <label className="cms-checkbox" style={{ marginTop: 20 }}>
                      <input
                        type="checkbox"
                        checked={form.showOnPublic}
                        onChange={(event) =>
                          setForm((prev) => ({ ...prev, showOnPublic: event.target.checked }))
                        }
                      />
                      <span>सार्वजनिक साइडबार में दिखाएं (Visible in Sidebar)</span>
                    </label>
                  </div>
                </div>

                <div className="cms-field">
                  <label htmlFor="cat-desc">विवरण (Description - SEO)</label>
                  <textarea
                    id="cat-desc"
                    rows={2}
                    placeholder="इस श्रेणी का संक्षिप्त विवरण..."
                    value={form.description}
                    onChange={(event) =>
                      setForm((prev) => ({ ...prev, description: event.target.value }))
                    }
                  />
                </div>

                <div className="cms-form-actions" style={{ marginTop: 8 }}>
                  <button type="submit" className="admin-btn-primary" disabled={saving}>
                    <FolderPlus size={15} />
                    <span>
                      {saving
                        ? 'सहेज रहे हैं…'
                        : editingId
                          ? 'श्रेणी अपडेट करें (Update Category)'
                          : 'नई श्रेणी जोड़ें (Create Category)'}
                    </span>
                  </button>
                  {editingId ? (
                    <button type="button" className="admin-btn-secondary" onClick={resetForm}>
                      रद्द करें (Cancel)
                    </button>
                  ) : null}
                </div>
              </form>
            </section>

            {/* Live Sidebar Preview Box */}
            <section className="admin-card">
              <h2>लाइव साइडबार प्रिव्यू (Sidebar Preview)</h2>
              <p className="cms-subtext" style={{ marginBottom: 12 }}>
                यह श्रेणी वेबसाइट के बाएं साइडबार <strong>STUDY CATEGORIES</strong> में इस तरह दिखेगी:
              </p>

              <div
                style={{
                  background: 'var(--surface-2, #f8fafc)',
                  padding: 16,
                  borderRadius: 12,
                  border: '1px solid var(--border)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <div
                  className="sidebar-card"
                  style={{
                    maxWidth: 260,
                    margin: '0 auto',
                    width: '100%',
                    background: 'var(--surface, #ffffff)',
                    boxShadow: '0 2px 10px rgba(0,0,0,0.06)',
                    borderRadius: 12,
                    padding: 14,
                  }}
                >
                  <p className="sidebar-title" style={{ fontSize: '0.78rem', fontWeight: 700, letterSpacing: '0.5px', color: 'var(--text-muted)' }}>
                    STUDY CATEGORIES
                  </p>
                  <ul className="side-list" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
                    <li>
                      <div
                        className="side-link is-active"
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 10,
                          padding: '8px 12px',
                          borderRadius: 10,
                          fontWeight: 600,
                          cursor: 'default',
                        }}
                      >
                        <span className={`tone tone-${form.tone || 'navy'}`}>
                          {typeof form.icon === 'string' && /^https?:\/\//i.test(form.icon) ? (
                            <img
                              src={form.icon}
                              alt=""
                              width={18}
                              height={18}
                              style={{ borderRadius: 4, objectFit: 'contain' }}
                            />
                          ) : (
                            <Icon name={form.icon || 'book'} size={18} />
                          )}
                        </span>
                        <span style={{ fontSize: '0.92rem' }}>
                          {form.name || 'Category Name'}
                        </span>
                      </div>
                    </li>
                  </ul>
                </div>

                <div
                  style={{
                    marginTop: 10,
                    fontSize: '0.82rem',
                    color: 'var(--text-muted)',
                    textAlign: 'center',
                  }}
                >
                  आइकन: <code>{form.icon || 'book'}</code> | रंग: <code>{form.tone || 'navy'}</code> | स्लग:{' '}
                  <code>/category/{form.slug || 'slug'}</code>
                </div>
              </div>

              <div style={{ marginTop: 20 }}>
                <h3 style={{ fontSize: '0.95rem', margin: '0 0 6px 0' }}>💡 सुझाव एवं निर्देश:</h3>
                <ul style={{ margin: 0, paddingLeft: 18, fontSize: '0.84rem', color: 'var(--text-muted)', lineHeight: 1.5 }}>
                  <li>नीचे दी गई सूची में <strong>↑ ऊपर</strong> और <strong>↓ नीचे</strong> बटन से श्रेणियों का प्रदर्शन क्रम तुरंत बदल सकते हैं।</li>
                  <li>किसी भी श्रेणी के सामने <strong>✏️ एडिट</strong> बटन दबाकर उसका नाम, आइकन या रंग बदला जा सकता है।</li>
                  <li><strong>आंख (Eye)</strong> आइकन पर क्लिक करके किसी श्रेणी को साइडबार से छिपाया या दिखाया जा सकता है।</li>
                </ul>
              </div>
            </section>
          </div>

          {/* Categories List & Ordering Table */}
          <section className="admin-card">
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 12,
                marginBottom: 14,
              }}
            >
              <div>
                <h2 style={{ margin: 0 }}>
                  सभी अध्ययन श्रेणियाँ (Study Categories — {categories.length})
                </h2>
                <p className="cms-muted" style={{ margin: 0, fontSize: '0.84rem' }}>
                  ↑ और ↓ तीरों की मदद से साइडबार में श्रेणियों का क्रम (Order) ऊपर या नीचे करें।
                </p>
              </div>

              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <input
                  type="search"
                  placeholder="खोजें (Search category)…"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  style={{
                    padding: '6px 12px',
                    borderRadius: 8,
                    border: '1px solid var(--border)',
                    fontSize: '0.86rem',
                  }}
                />
                <button
                  type="button"
                  className="admin-btn-secondary"
                  onClick={handleSeedDefaults}
                  title="Restore or add default 4 categories (History, Geography, Civics, GK)"
                >
                  <Sparkles size={14} />
                  <span>डिफ़ॉल्ट रीसेट करें</span>
                </button>
              </div>
            </div>

            {categories.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '36px 16px' }}>
                <p className="cms-muted" style={{ marginBottom: 12 }}>
                  डेटाबेस में कोई श्रेणी नहीं मिली। नीचे बटन दबाकर डिफ़ॉल्ट अध्ययन श्रेणियाँ लोड करें।
                </p>
                <button type="button" className="admin-btn-primary" onClick={handleSeedDefaults}>
                  <Sparkles size={15} />
                  <span>डिफ़ॉल्ट श्रेणियाँ लोड करें (Seed Default Categories)</span>
                </button>
              </div>
            ) : (
              <div className="cms-table-wrap">
                <table className="cms-table">
                  <thead>
                    <tr>
                      <th style={{ width: 110 }}>क्रम (Order)</th>
                      <th>आइकन व नाम</th>
                      <th>URL स्लग</th>
                      <th>रंग (Tone)</th>
                      <th>पैरेंट</th>
                      <th>साइडबार स्थिति</th>
                      <th style={{ textAlign: 'right' }}>क्रियाएं (Actions)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredCategories.map((cat, index) => {
                      const isUrlIcon =
                        typeof cat.icon === 'string' && /^https?:\/\//i.test(cat.icon)
                      const isFirst = index === 0
                      const isLast = index === filteredCategories.length - 1

                      return (
                        <tr
                          key={cat.id}
                          style={editingId === cat.id ? { background: 'var(--accent-soft)' } : {}}
                        >
                          {/* Order & Up/Down Arrows */}
                          <td>
                            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                              <button
                                type="button"
                                className="admin-icon-btn"
                                onClick={() => handleMoveUp(index)}
                                disabled={isFirst}
                                title={isFirst ? 'पहले स्थान पर है' : 'ऊपर ले जाएं (Move Up)'}
                                style={{ opacity: isFirst ? 0.3 : 1, padding: 4 }}
                              >
                                <ArrowUp size={14} />
                              </button>
                              <button
                                type="button"
                                className="admin-icon-btn"
                                onClick={() => handleMoveDown(index)}
                                disabled={isLast}
                                title={isLast ? 'अंतिम स्थान पर है' : 'नीचे ले जाएं (Move Down)'}
                                style={{ opacity: isLast ? 0.3 : 1, padding: 4 }}
                              >
                                <ArrowDown size={14} />
                              </button>
                              <span style={{ fontWeight: 700, fontSize: '0.85rem', minWidth: 22, textAlign: 'center' }}>
                                {index + 1}
                              </span>
                            </div>
                          </td>

                          {/* Name & Icon */}
                          <td>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                              <span
                                className={`tone tone-${cat.tone || 'navy'}`}
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  width: 32,
                                  height: 32,
                                  borderRadius: 8,
                                }}
                              >
                                {isUrlIcon ? (
                                  <img
                                    src={cat.icon}
                                    alt=""
                                    width={18}
                                    height={18}
                                    style={{ borderRadius: 3 }}
                                  />
                                ) : (
                                  <Icon name={cat.icon || 'book'} size={17} />
                                )}
                              </span>
                              <div>
                                <strong style={{ fontSize: '0.94rem' }}>{cat.name}</strong>
                                {cat.description ? (
                                  <div className="cms-subtext">{cat.description}</div>
                                ) : null}
                              </div>
                            </div>
                          </td>

                          {/* Slug & Target URL */}
                          <td>
                            <code>/category/{cat.slug}</code>
                            {cat.targetUrl || cat.url ? (
                              <div
                                style={{
                                  fontSize: '0.78rem',
                                  color: '#2563eb',
                                  marginTop: 3,
                                  wordBreak: 'break-all',
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: 4,
                                }}
                                title="कस्टम विजिट लिंक"
                              >
                                <span>🔗</span>
                                <span>{cat.targetUrl || cat.url}</span>
                              </div>
                            ) : null}
                          </td>

                          {/* Tone */}
                          <td>
                            <span
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 6,
                                fontSize: '0.82rem',
                                textTransform: 'capitalize',
                              }}
                            >
                              <span
                                style={{
                                  width: 10,
                                  height: 10,
                                  borderRadius: '50%',
                                  display: 'inline-block',
                                  background:
                                    cat.tone === 'amber'
                                      ? '#f59e0b'
                                      : cat.tone === 'teal'
                                        ? '#14b8a6'
                                        : cat.tone === 'violet'
                                          ? '#8b5cf6'
                                          : cat.tone === 'blue'
                                            ? '#3b82f6'
                                            : cat.tone === 'red'
                                              ? '#ef4444'
                                              : '#334155',
                                }}
                              />
                              {cat.tone || 'navy'}
                            </span>
                          </td>

                          {/* Parent */}
                          <td>
                            {cat.parentId ? categoryNameById[cat.parentId] || cat.parentId : '—'}
                          </td>

                          {/* Visibility Toggle */}
                          <td>
                            <button
                              type="button"
                              className={
                                cat.showOnPublic !== false
                                  ? 'cms-badge is-published'
                                  : 'cms-badge'
                              }
                              onClick={() => handleToggleVisibility(cat)}
                              style={{
                                cursor: 'pointer',
                                border: 'none',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 4,
                              }}
                              title="क्लिक करके स्थिति बदलें"
                            >
                              {cat.showOnPublic !== false ? (
                                <>
                                  <Eye size={12} />
                                  <span>प्रदर्शित (Visible)</span>
                                </>
                              ) : (
                                <>
                                  <EyeOff size={12} />
                                  <span>छिपी हुई (Hidden)</span>
                                </>
                              )}
                            </button>
                          </td>

                          {/* Action Buttons */}
                          <td style={{ textAlign: 'right' }}>
                            <div className="cms-row-actions" style={{ justifyContent: 'flex-end' }}>
                              <button
                                type="button"
                                className="admin-icon-btn"
                                onClick={() => startEdit(cat)}
                                title="श्रेणी संपादित करें (Edit)"
                              >
                                <Edit3 size={15} />
                              </button>
                              <button
                                type="button"
                                className="admin-icon-btn"
                                onClick={() => handleDeleteCategory(cat)}
                                title="हटाएं (Delete)"
                                style={{ color: '#ef4444' }}
                              >
                                <Trash2 size={15} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      ) : (
        /* Tags & Labels Tab */
        <section className="admin-card">
          <h2>Tags / Labels ({tags.length})</h2>
          <p className="cms-subtext" style={{ marginBottom: 14 }}>
            आर्टिकल्स और पोस्ट्स के लिए टैग्स/लेबल्स प्रबंधित करें।
          </p>
          <form className="cms-inline-add" onSubmit={handleAddTag} style={{ maxWidth: 480 }}>
            <input
              type="text"
              placeholder="नया टैग जोड़ें (उदा. PGT Geography, NCERT Class 12)"
              value={newTagName}
              onChange={(event) => setNewTagName(event.target.value)}
            />
            <button type="submit" className="admin-btn-primary">
              <Plus size={15} />
              <span>टैग जोड़ें</span>
            </button>
          </form>

          {tags.length === 0 ? (
            <p className="cms-muted">अभी तक कोई टैग नहीं बनाया गया है।</p>
          ) : (
            <div className="cms-tag-cloud" style={{ marginTop: 16 }}>
              {tags.map((tag) => (
                <span key={tag.id} className="cms-tag-pill">
                  <Tag size={12} />
                  <span>{tag.name}</span>
                  <button
                    type="button"
                    onClick={() => handleDeleteTag(tag)}
                    aria-label={`Delete ${tag.name}`}
                    title={`Delete ${tag.name}`}
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  )
}
