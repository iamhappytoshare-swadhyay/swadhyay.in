import { useState } from 'react'
import { createPortal } from 'react-dom'
import { addDoc, collection, serverTimestamp } from 'firebase/firestore'
import Icon from './Icon.jsx'
import { useAuth } from '../context/AuthContext.jsx'
import { STUDENT_ITEMS } from '../routes.js'
import { db } from '../firebase.js'

const WHATSAPP_URL = 'https://wa.me/918077144101'
const TELEGRAM_URL = 'https://t.me/Pradeepgic'

export default function RightSidebar({ t, view, open, onNavigate }) {
  const { user, isAdmin, authBusy, signOutUser } = useAuth()
  const [talkOpen, setTalkOpen] = useState(false)
  const [adminModalOpen, setAdminModalOpen] = useState(false)
  const [senderName, setSenderName] = useState('')
  const [senderContact, setSenderContact] = useState('')
  const [queryText, setQueryText] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [submitStatus, setSubmitStatus] = useState(null)

  function openAdminModal() {
    setSenderName((prev) => prev || user?.displayName || '')
    setSenderContact((prev) => prev || user?.email || '')
    setSubmitStatus(null)
    setAdminModalOpen(true)
  }

  function closeAdminModal() {
    if (submitting) return
    setAdminModalOpen(false)
  }

  async function handleQuerySubmit(event) {
    event.preventDefault()
    const cleanQuery = queryText.trim()
    if (!cleanQuery) {
      setSubmitStatus({ type: 'error', text: 'कृपया अपनी Query / संदेश लिखें।' })
      return
    }
    if (!db) {
      setSubmitStatus({ type: 'error', text: 'Database उपलब्ध नहीं है। कृपया बाद में प्रयास करें।' })
      return
    }

    setSubmitting(true)
    setSubmitStatus(null)
    try {
      await addDoc(collection(db, 'question_reports'), {
        type: 'student_message',
        quizTitle: 'Talk to Us — Message to Admin',
        questionText: 'Student Query',
        description: cleanQuery,
        studentName: senderName.trim() || user?.displayName || 'Student',
        studentEmail: senderContact.trim() || user?.email || '',
        studentUid: user?.uid || '',
        status: 'pending',
        createdAt: serverTimestamp(),
      })
      setQueryText('')
      setSubmitStatus({
        type: 'success',
        text: 'आपका संदेश Admin को सफलतापूर्वक भेज दिया गया है! हम जल्द ही आपसे संपर्क करेंगे।',
      })
    } catch (err) {
      setSubmitStatus({
        type: 'error',
        text: err?.message || 'संदेश भेजने में त्रुटि हुई। कृपया पुनः प्रयास करें।',
      })
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <aside
      id="student-dashboard"
      className={open ? 'sidebar is-open' : 'sidebar'}
      aria-label={t.dashboardTitle}
    >
      <div className="sidebar-card">
        <p className="sidebar-title">{t.dashboardTitle}</p>
        <ul className="side-list">
          {STUDENT_ITEMS.map((item) => {
            const active = view === item.id
            return (
              <li key={item.id}>
                <button
                  type="button"
                  className={active ? 'side-link is-active' : 'side-link'}
                  aria-current={active ? 'page' : undefined}
                  onClick={() => onNavigate(item.path)}
                >
                  <span className={`tone tone-${item.tone}`}>
                    <Icon name={item.icon} size={18} />
                  </span>
                  <span>{t.student[item.id]}</span>
                </button>
              </li>
            )
          })}

          {isAdmin ? (
            <li>
              <button
                type="button"
                className="side-link"
                onClick={() => onNavigate('/admin')}
              >
                <span className="tone tone-amber">
                  <Icon name="shield" size={18} />
                </span>
                <span>{t.adminPanel || 'Admin'}</span>
              </button>
            </li>
          ) : null}

          {user && isAdmin ? (
            <li>
              <button
                type="button"
                className="side-link side-link-logout"
                disabled={authBusy}
                onClick={() => signOutUser()}
              >
                <span className="tone tone-red">
                  <Icon name="logout" size={18} />
                </span>
                <span>{t.signOut || 'Logout'}</span>
              </button>
            </li>
          ) : null}

          <li className="talk-to-us-item">
            <button
              type="button"
              className={`side-link talk-to-us-trigger${talkOpen ? ' is-open' : ''}`}
              aria-expanded={talkOpen}
              onClick={() => setTalkOpen((prev) => !prev)}
            >
              <span className="tone tone-teal">
                <Icon name="message" size={18} />
              </span>
              <span>Talk to us</span>
              <span className="talk-to-us-chevron" aria-hidden="true">
                {talkOpen ? '▾' : '▸'}
              </span>
            </button>

            {talkOpen ? (
              <div className="talk-to-us-menu" role="group" aria-label="Talk to us options">
                <button
                  type="button"
                  className="talk-to-us-option talk-to-us-option--admin"
                  onClick={openAdminModal}
                >
                  <Icon name="send" size={15} />
                  <span>Message to Admin</span>
                </button>
                <a
                  href={WHATSAPP_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="talk-to-us-option talk-to-us-option--whatsapp"
                >
                  <Icon name="externalLink" size={15} />
                  <span>Whatsapp</span>
                </a>
                <a
                  href={TELEGRAM_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="talk-to-us-option talk-to-us-option--telegram"
                >
                  <Icon name="externalLink" size={15} />
                  <span>Telegram</span>
                </a>
              </div>
            ) : null}
          </li>
        </ul>
      </div>

      {adminModalOpen && typeof document !== 'undefined'
        ? createPortal(
            <div
              className="talk-modal-backdrop"
              role="presentation"
              onClick={closeAdminModal}
            >
              <div
                className="talk-modal"
                role="dialog"
                aria-modal="true"
                aria-labelledby="talk-admin-modal-title"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="talk-modal-header">
                  <div className="talk-modal-title-wrap">
                    <span className="tone tone-teal">
                      <Icon name="message" size={18} />
                    </span>
                    <div>
                      <h3 id="talk-admin-modal-title">Message to Admin</h3>
                      <p>अपनी समस्या, सुझाव या सवाल लिखकर सीधे Admin को भेजें।</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="talk-modal-close"
                    onClick={closeAdminModal}
                    aria-label="Close"
                  >
                    <Icon name="x" size={18} />
                  </button>
                </div>

                <form className="talk-modal-form" onSubmit={handleQuerySubmit}>
                  <div className="talk-modal-row">
                    <label className="talk-modal-field">
                      <span>नाम (Name)</span>
                      <input
                        type="text"
                        value={senderName}
                        onChange={(e) => setSenderName(e.target.value)}
                        placeholder="आपका नाम"
                        disabled={submitting}
                      />
                    </label>
                    <label className="talk-modal-field">
                      <span>मोबाइल / ईमेल (Optional)</span>
                      <input
                        type="text"
                        value={senderContact}
                        onChange={(e) => setSenderContact(e.target.value)}
                        placeholder="Email या WhatsApp नंबर"
                        disabled={submitting}
                      />
                    </label>
                  </div>

                  <label className="talk-modal-field">
                    <span>आपकी Query / संदेश *</span>
                    <textarea
                      rows={4}
                      value={queryText}
                      onChange={(e) => setQueryText(e.target.value)}
                      placeholder="यहाँ अपनी query या संदेश विस्तार से लिखें..."
                      required
                      disabled={submitting}
                    />
                  </label>

                  {submitStatus ? (
                    <div
                      className={`talk-modal-status is-${submitStatus.type}`}
                      role="status"
                    >
                      {submitStatus.text}
                    </div>
                  ) : null}

                  <div className="talk-modal-actions">
                    <button
                      type="button"
                      className="talk-modal-btn-cancel"
                      onClick={closeAdminModal}
                      disabled={submitting}
                    >
                      बंद करें
                    </button>
                    <button
                      type="submit"
                      className="talk-modal-btn-submit"
                      disabled={submitting}
                    >
                      <Icon name="send" size={15} />
                      <span>{submitting ? 'भेजा जा रहा है...' : 'Submit Query'}</span>
                    </button>
                  </div>
                </form>
              </div>
            </div>,
            document.body,
          )
        : null}
    </aside>
  )
}
