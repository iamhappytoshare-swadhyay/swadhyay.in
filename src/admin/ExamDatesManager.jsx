import { useEffect, useState } from 'react'
import { Calendar, Clock, Edit3, Plus, Save, Trash2, X } from 'lucide-react'
import { useAuth } from '../context/AuthContext.jsx'
import { adminConfirm } from './adminDialog.jsx'
import {
  deleteExamDate,
  listExamCountdownRows,
  listExamDates,
  saveExamCountdownRows,
  saveExamDate,
} from '../services/examDatesService.js'

const EMPTY_FORM = {
  examName: '',
  organization: '',
  category: '',
  applyStartDate: '',
  lastDate: '',
  examDates: [''],
  examDateNote: '',
  description: '',
  applyUrl: '',
  notificationUrl: '',
  pyqUrl: '',
  published: true,
  order: 10,
}

function formatDdMmYyyyStr(dateStr) {
  if (!dateStr) return '—'
  const m = String(dateStr).trim().match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (!m) return dateStr
  return `${m[3]}-${m[2]}-${m[1]}`
}

function daysRemainingLabel(dateStr) {
  if (!dateStr) return '—'
  const m = String(dateStr).trim().match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (!m) return dateStr
  const target = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
  const now = new Date()
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const diff = Math.round((target.getTime() - today.getTime()) / 86400000)
  if (diff > 0) return `${diff} दिन शेष`
  if (diff === 0) return 'आज'
  return 'समाप्त'
}

export default function ExamDatesManager() {
  const { user } = useAuth()
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [editingId, setEditingId] = useState('')
  const [form, setForm] = useState(EMPTY_FORM)
  const [feedback, setFeedback] = useState(null)

  // Quick 3-column Exam Countdown Table state (Exam, Date -> auto Days Left)
  const [countdownRows, setCountdownRows] = useState([])
  const [cdExamName, setCdExamName] = useState('')
  const [cdExamDate, setCdExamDate] = useState('')
  const [cdEditingId, setCdEditingId] = useState('')
  const [cdSaving, setCdSaving] = useState(false)

  async function refreshList() {
    setLoading(true)
    try {
      const [list, cdList] = await Promise.all([listExamDates(), listExamCountdownRows()])
      setItems(list)
      setCountdownRows(cdList)
    } catch (err) {
      setFeedback({ type: 'error', text: err?.message || 'परीक्षा तिथियाँ लोड करने में त्रुटि।' })
    } finally {
      setLoading(false)
    }
  }

  async function handleCountdownSave(e) {
    e.preventDefault()
    if (!cdExamName.trim() || !cdExamDate) {
      setFeedback({ type: 'error', text: 'कृपया परीक्षा का नाम और दिनांक दोनों दर्ज करें।' })
      return
    }
    setCdSaving(true)
    setFeedback(null)
    try {
      const nextRows = cdEditingId
        ? countdownRows.map((r) =>
            r.id === cdEditingId
              ? { ...r, examName: cdExamName.trim(), examDate: cdExamDate }
              : r,
          )
        : [
            ...countdownRows,
            {
              id: `ec_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              examName: cdExamName.trim(),
              examDate: cdExamDate,
            },
          ]
      const saved = await saveExamCountdownRows(nextRows, user)
      setCountdownRows(saved)
      setCdExamName('')
      setCdExamDate('')
      setCdEditingId('')
      setFeedback({ type: 'success', text: 'काउंटडाउन टेबल सफलतापूर्वक सेव हो गई!' })
    } catch (err) {
      setFeedback({ type: 'error', text: err?.message || 'काउंटडाउन टेबल सेव नहीं हो सकी।' })
    } finally {
      setCdSaving(false)
    }
  }

  async function handleCountdownDelete(rowId) {
    setCdSaving(true)
    setFeedback(null)
    try {
      const nextRows = countdownRows.filter((r) => r.id !== rowId)
      const saved = await saveExamCountdownRows(nextRows, user)
      setCountdownRows(saved)
      if (cdEditingId === rowId) {
        setCdEditingId('')
        setCdExamName('')
        setCdExamDate('')
      }
      setFeedback({ type: 'success', text: 'एंट्री हटा दी गई!' })
    } catch (err) {
      setFeedback({ type: 'error', text: err?.message || 'एंट्री हटाने में त्रुटि।' })
    } finally {
      setCdSaving(false)
    }
  }

  useEffect(() => {
    refreshList()
  }, [])

  function handleEdit(item) {
    const datesArr =
      Array.isArray(item.examDates) && item.examDates.length > 0
        ? item.examDates
        : item.examDate
          ? [item.examDate]
          : ['']
    setEditingId(item.id)
    setForm({
      examName: item.examName || '',
      organization: item.organization || '',
      category: item.category || '',
      applyStartDate: item.applyStartDate || '',
      lastDate: item.lastDate || '',
      examDates: datesArr,
      examDateNote: item.examDateNote || '',
      description: item.description || '',
      applyUrl: item.applyUrl || '',
      notificationUrl: item.notificationUrl || '',
      pyqUrl: item.pyqUrl || '',
      published: item.published !== false,
      order: item.order ?? 10,
    })
    setFeedback(null)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  function handleReset() {
    setEditingId('')
    setForm({ ...EMPTY_FORM, order: (items.length + 1) * 10 })
  }

  async function handleSubmit(e) {
    e.preventDefault()
    if (!form.examName.trim()) {
      setFeedback({ type: 'error', text: 'कृपया परीक्षा का नाम (Exam Name) दर्ज करें।' })
      return
    }
    setSaving(true)
    setFeedback(null)
    try {
      await saveExamDate({ id: editingId || '', data: form, user })
      setFeedback({
        type: 'success',
        text: editingId
          ? `"${form.examName}" सफलतापूर्वक अपडेट हो गया!`
          : `"${form.examName}" सफलतापूर्वक जोड़ा गया!`,
      })
      handleReset()
      await refreshList()
    } catch (err) {
      setFeedback({ type: 'error', text: err?.message || 'सेव करने में समस्या आई।' })
    } finally {
      setSaving(false)
    }
  }

  async function handleDelete(item) {
    if (!(await adminConfirm(`क्या आप "${item.examName}" को हटाना चाहते हैं?`))) return
    try {
      await deleteExamDate(item.id, item.examName, user)
      if (editingId === item.id) handleReset()
      setFeedback({ type: 'success', text: `"${item.examName}" हटा दिया गया।` })
      await refreshList()
    } catch (err) {
      setFeedback({ type: 'error', text: err?.message || 'हटाने में समस्या आई।' })
    }
  }

  return (
    <div className="qz-wrap">
      {feedback ? (
        <div
          className={
            feedback.type === 'error' ? 'qz-status-banner is-error' : 'qz-status-banner is-success'
          }
          style={{ marginBottom: 14 }}
        >
          {feedback.text}
        </div>
      ) : null}

      {/* Quick 3-Column Exam Countdown Table Manager (shown above Search Box on Exam Update page) */}
      <section className="qz-card" style={{ marginBottom: 18 }}>
        <div className="qz-card-head">
          <div className="qz-card-title">
            <Calendar size={18} />
            <h2>आगामी परीक्षा टेबल (Exam Update सर्च बॉक्स के ऊपर)</h2>
          </div>
          {cdEditingId ? (
            <button
              type="button"
              className="admin-pill-link"
              onClick={() => {
                setCdEditingId('')
                setCdExamName('')
                setCdExamDate('')
              }}
            >
              <X size={14} />
              <span>रद्द करें</span>
            </button>
          ) : null}
        </div>
        <p className="cms-subtext" style={{ marginTop: 4, marginBottom: 12 }}>
          यहाँ केवल <strong>परीक्षा</strong> और <strong>दिनांक</strong> दर्ज करें — <strong>शेष दिन</strong> सिस्टम स्वतः कैल्कुलेट करेगा (परीक्षा का दिन छोड़कर)।
        </p>

        <form
          onSubmit={handleCountdownSave}
          style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'flex-end' }}
        >
          <div className="cms-field" style={{ flex: '1 1 220px', marginBottom: 0 }}>
            <label htmlFor="cd-exam-name">परीक्षा (Exam) *</label>
            <input
              id="cd-exam-name"
              type="text"
              required
              placeholder="उदा. KVS PGT / UPTET / EMRS"
              value={cdExamName}
              onChange={(e) => setCdExamName(e.target.value)}
            />
          </div>
          <div className="cms-field" style={{ flex: '0 1 180px', marginBottom: 0 }}>
            <label htmlFor="cd-exam-date">दिनांक (Date) *</label>
            <input
              id="cd-exam-date"
              type="date"
              required
              value={cdExamDate}
              onChange={(e) => setCdExamDate(e.target.value)}
            />
          </div>
          <button type="submit" className="qz-btn-publish" disabled={cdSaving}>
            {cdEditingId ? <Save size={15} /> : <Plus size={15} />}
            <span>{cdSaving ? 'सेव हो रहा...' : cdEditingId ? 'अपडेट करें' : 'जोड़ें'}</span>
          </button>
        </form>

        {countdownRows.length > 0 ? (
          <div className="admin-table-scroll" style={{ marginTop: 14 }}>
            <table className="admin-table">
              <thead>
                <tr>
                  <th>परीक्षा</th>
                  <th>दिनांक</th>
                  <th>शेष दिन (Auto)</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {countdownRows.map((row) => (
                  <tr key={row.id}>
                    <td>
                      <strong>{row.examName}</strong>
                    </td>
                    <td>{formatDdMmYyyyStr(row.examDate)}</td>
                    <td>
                      {(() => {
                        const label = daysRemainingLabel(row.examDate)
                        const isPast = label === 'समाप्त'
                        return (
                          <span className={`cms-badge ${isPast ? 'is-draft' : 'is-published'}`}>
                            {isPast ? 'समाप्त (स्वतः छिपा हुआ)' : label}
                          </span>
                        )
                      })()}
                    </td>
                    <td>
                      <div className="cms-row-actions">
                        <button
                          type="button"
                          className="admin-icon-btn"
                          onClick={() => {
                            setCdEditingId(row.id)
                            setCdExamName(row.examName)
                            setCdExamDate(row.examDate)
                          }}
                          title="Edit"
                        >
                          <Edit3 size={14} />
                        </button>
                        <button
                          type="button"
                          className="admin-icon-btn"
                          onClick={() => handleCountdownDelete(row.id)}
                          title="Delete"
                          disabled={cdSaving}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </section>

      <form className="qz-card" onSubmit={handleSubmit}>
        <div className="qz-card-head">
          <div className="qz-card-title">
            <Clock size={18} />
            <h2>
              {editingId ? 'परीक्षा तिथि संपादित करें (Edit Exam Date)' : 'नई परीक्षा तिथि जोड़ें (Add Exam Date)'}
            </h2>
          </div>
          {editingId ? (
            <button type="button" className="admin-pill-link" onClick={handleReset}>
              <X size={14} />
              <span>रद्द करें</span>
            </button>
          ) : null}
        </div>

        <div className="qz-form-grid" style={{ marginTop: 12 }}>
          <div className="cms-field">
            <label htmlFor="ed-name">परीक्षा का नाम (Exam Name) *</label>
            <input
              id="ed-name"
              type="text"
              required
              placeholder="उदा. UPTET 2026 / KVS PGT"
              value={form.examName}
              onChange={(e) => setForm((p) => ({ ...p, examName: e.target.value }))}
            />
          </div>

          <div className="cms-field">
            <label htmlFor="ed-org">संस्था / बोर्ड (Organization)</label>
            <input
              id="ed-org"
              type="text"
              placeholder="उदा. UPESSC / CBSE / SSC"
              value={form.organization}
              onChange={(e) => setForm((p) => ({ ...p, organization: e.target.value }))}
            />
          </div>

          <div className="cms-field">
            <label htmlFor="ed-cat">श्रेणी (Category)</label>
            <input
              id="ed-cat"
              type="text"
              placeholder="उदा. Teaching, SSC, UPSC, State"
              value={form.category}
              onChange={(e) => setForm((p) => ({ ...p, category: e.target.value }))}
            />
          </div>

          <div className="cms-field">
            <label htmlFor="ed-apply-start">आवेदन प्रारंभ तिथि (Apply Start Date)</label>
            <input
              id="ed-apply-start"
              type="date"
              value={form.applyStartDate}
              onChange={(e) => setForm((p) => ({ ...p, applyStartDate: e.target.value }))}
            />
          </div>

          <div className="cms-field">
            <label htmlFor="ed-last-date">अंतिम तिथि (Last Date to Apply)</label>
            <input
              id="ed-last-date"
              type="date"
              value={form.lastDate}
              onChange={(e) => setForm((p) => ({ ...p, lastDate: e.target.value }))}
            />
          </div>

          <div className="cms-field">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <label htmlFor="ed-exam-date-0" style={{ margin: 0 }}>
                परीक्षा तिथि (Exam Date)
              </label>
              <button
                type="button"
                className="admin-icon-btn"
                title="एक और परीक्षा तिथि जोड़ें"
                aria-label="एक और परीक्षा तिथि जोड़ें"
                onClick={() =>
                  setForm((p) => ({
                    ...p,
                    examDates: [...(Array.isArray(p.examDates) ? p.examDates : ['']), ''],
                  }))
                }
                style={{ width: 26, height: 26, borderRadius: 6 }}
              >
                <Plus size={14} />
              </button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 4 }}>
              {(Array.isArray(form.examDates) && form.examDates.length > 0 ? form.examDates : ['']).map(
                (dateVal, idx) => (
                  <div key={idx} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <input
                      id={idx === 0 ? 'ed-exam-date-0' : `ed-exam-date-${idx}`}
                      type="date"
                      value={dateVal}
                      style={{ flex: 1 }}
                      onChange={(e) => {
                        const val = e.target.value
                        setForm((p) => {
                          const next = [...(Array.isArray(p.examDates) ? p.examDates : [''])]
                          next[idx] = val
                          return { ...p, examDates: next }
                        })
                      }}
                    />
                    {idx > 0 ? (
                      <button
                        type="button"
                        className="admin-icon-btn"
                        title="तिथि हटाएं"
                        aria-label="तिथि हटाएं"
                        onClick={() =>
                          setForm((p) => ({
                            ...p,
                            examDates: (p.examDates || []).filter((_, i) => i !== idx),
                          }))
                        }
                      >
                        <X size={14} />
                      </button>
                    ) : null}
                  </div>
                ),
              )}
            </div>
          </div>

          <div className="cms-field">
            <label htmlFor="ed-exam-note">परीक्षा तिथि नोट (यदि तिथि निश्चित न हो)</label>
            <input
              id="ed-exam-note"
              type="text"
              placeholder="उदा. जनवरी 2027 (संभावित)"
              value={form.examDateNote}
              onChange={(e) => setForm((p) => ({ ...p, examDateNote: e.target.value }))}
            />
          </div>

          <div className="cms-field">
            <label htmlFor="ed-order">क्रम (Display Order)</label>
            <input
              id="ed-order"
              type="number"
              min={0}
              value={form.order}
              onChange={(e) => setForm((p) => ({ ...p, order: Number(e.target.value || 0) }))}
            />
          </div>

          <div className="cms-field">
            <label htmlFor="ed-apply-url">आवेदन / आधिकारिक वेबसाइट लिंक</label>
            <input
              id="ed-apply-url"
              type="url"
              placeholder="https://..."
              value={form.applyUrl}
              onChange={(e) => setForm((p) => ({ ...p, applyUrl: e.target.value }))}
            />
          </div>

          <div className="cms-field">
            <label htmlFor="ed-notif-url">नोटिफिकेशन PDF / लिंक (Notification)</label>
            <input
              id="ed-notif-url"
              type="url"
              placeholder="https://..."
              value={form.notificationUrl}
              onChange={(e) => setForm((p) => ({ ...p, notificationUrl: e.target.value }))}
            />
          </div>

          <div className="cms-field">
            <label htmlFor="ed-pyq-url">PYQ लिंक (Previous Year Questions)</label>
            <input
              id="ed-pyq-url"
              type="url"
              placeholder="https://swadhyay.in/pyq या लिंक..."
              value={form.pyqUrl}
              onChange={(e) => setForm((p) => ({ ...p, pyqUrl: e.target.value }))}
            />
          </div>

          <div className="cms-field qz-full-span">
            <label htmlFor="ed-desc">संक्षिप्त विवरण / योग्यता / शुल्क जानकारी</label>
            <textarea
              id="ed-desc"
              rows={2}
              placeholder="महत्वपूर्ण बिंदु, शुल्क, पात्रता या परीक्षा से जुड़ी अन्य जानकारी..."
              value={form.description}
              onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
            />
          </div>

          <div className="cms-field" style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <input
              id="ed-published"
              type="checkbox"
              checked={form.published}
              onChange={(e) => setForm((p) => ({ ...p, published: e.target.checked }))}
              style={{ width: 'auto' }}
            />
            <label htmlFor="ed-published" style={{ margin: 0, cursor: 'pointer' }}>
              वेबसाइट पर दिखाएं (Published)
            </label>
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 16 }}>
          <button type="submit" className="qz-btn-publish" disabled={saving}>
            {editingId ? <Save size={16} /> : <Plus size={16} />}
            <span>{saving ? 'सेव हो रहा है...' : editingId ? 'अपडेट करें' : 'परीक्षा तिथि सेव करें'}</span>
          </button>
        </div>
      </form>

      <section className="qz-card" style={{ marginTop: 18 }}>
        <div className="qz-card-head">
          <div className="qz-card-title">
            <Calendar size={18} />
            <h2>सभी परीक्षा तिथियाँ ({items.length})</h2>
          </div>
        </div>

        {loading ? (
          <p className="admin-empty">लोड हो रहा है...</p>
        ) : items.length === 0 ? (
          <p className="admin-empty">अभी कोई परीक्षा तिथि दर्ज नहीं है। ऊपर दिए गए फॉर्म से जोड़ें।</p>
        ) : (
          <div className="admin-table-scroll" style={{ marginTop: 12 }}>
            <table className="admin-table">
              <thead>
                <tr>
                  <th>क्रम</th>
                  <th>परीक्षा</th>
                  <th>आवेदन प्रारंभ</th>
                  <th>अंतिम तिथि</th>
                  <th>परीक्षा तिथि</th>
                  <th>स्थिति</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.id}>
                    <td>{item.order}</td>
                    <td>
                      <strong>{item.examName}</strong>
                      {item.organization ? (
                        <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                          {item.organization}
                        </div>
                      ) : null}
                    </td>
                    <td>{formatDdMmYyyyStr(item.applyStartDate)}</td>
                    <td>
                      <div>{formatDdMmYyyyStr(item.lastDate)}</div>
                      {item.lastDate ? (
                        <small style={{ color: 'var(--text-muted)' }}>
                          {daysRemainingLabel(item.lastDate)}
                        </small>
                      ) : null}
                    </td>
                    <td>
                      {Array.isArray(item.examDates) && item.examDates.length > 0 ? (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                          {item.examDates.map((d, i) => (
                            <div key={i}>
                              <span>{formatDdMmYyyyStr(d)}</span>{' '}
                              <small style={{ color: 'var(--text-muted)' }}>
                                ({daysRemainingLabel(d)})
                              </small>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div>{item.examDateNote || '—'}</div>
                      )}
                    </td>
                    <td>
                      <span className={`cms-badge ${item.published ? 'is-published' : ''}`}>
                        {item.published ? 'Published' : 'Draft'}
                      </span>
                    </td>
                    <td>
                      <div className="cms-row-actions">
                        <button
                          type="button"
                          className="admin-icon-btn"
                          onClick={() => handleEdit(item)}
                          title="Edit"
                        >
                          <Edit3 size={14} />
                        </button>
                        <button
                          type="button"
                          className="admin-icon-btn"
                          onClick={() => handleDelete(item)}
                          title="Delete"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}
