import { useRef, useState } from 'react'
import {
  Check,
  ExternalLink,
  FolderUp,
  Globe,
  Loader2,
  Smartphone,
  Trash2,
  Upload,
  X,
} from 'lucide-react'
import MediaLibrary from '../MediaLibrary.jsx'
import { uploadMediaFile } from '../../services/mediaService.js'

export default function IconUploadField({
  id,
  label,
  value,
  onChange,
  placeholder = 'https://notes.swadhyay.in/branding/...',
  helpText = '',
  previewType = 'favicon', // 'favicon' | 'pwa' | 'logo'
  siteName = 'Swadhyay',
  user,
  getIdToken,
  accept = 'image/png,image/x-icon,image/svg+xml,image/jpeg,image/webp,.ico',
  folder = 'branding',
}) {
  const [pickerOpen, setPickerOpen] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [uploadProgress, setUploadProgress] = useState(0)
  const [errorMessage, setErrorMessage] = useState('')
  const [successNotice, setSuccessNotice] = useState(false)
  const fileInputRef = useRef(null)

  async function handleFileSelected(event) {
    const file = event.target.files?.[0]
    if (!file) return

    // Clear input so selecting the same file again triggers change
    event.target.value = ''
    setErrorMessage('')
    setUploading(true)
    setUploadProgress(0)
    setSuccessNotice(false)

    try {
      let idToken
      if (typeof getIdToken === 'function') {
        idToken = await getIdToken()
      } else if (user && typeof user.getIdToken === 'function') {
        idToken = await user.getIdToken()
      }

      const uploaded = await uploadMediaFile({
        file,
        folder,
        idToken,
        user,
        onProgress: (percent) => setUploadProgress(percent),
      })

      if (uploaded?.url) {
        onChange(uploaded.url)
        setSuccessNotice(true)
        setTimeout(() => setSuccessNotice(false), 3500)
      } else {
        throw new Error('Upload succeeded but no public URL was returned.')
      }
    } catch (err) {
      setErrorMessage(err?.message || 'File upload failed. Please try again or paste a URL.')
    } finally {
      setUploading(false)
      setUploadProgress(0)
    }
  }

  return (
    <div className="cms-field icon-upload-field">
      <div className="icon-field-header">
        <label htmlFor={id} className="icon-field-label">
          {label}
        </label>
        {value ? (
          <span className="icon-status-badge is-configured">
            <Check size={12} /> सक्रिय (Active)
          </span>
        ) : (
          <span className="icon-status-badge is-empty">डिफ़ॉल्ट (Default)</span>
        )}
      </div>

      {helpText ? <p className="cms-subtext icon-help-text">{helpText}</p> : null}

      <div className="icon-action-toolbar">
        {/* Hidden file input */}
        <input
          ref={fileInputRef}
          type="file"
          accept={accept}
          style={{ display: 'none' }}
          onChange={handleFileSelected}
        />

        {/* Direct upload button */}
        <button
          type="button"
          className="admin-btn-secondary icon-btn-upload"
          onClick={() => fileInputRef.current?.click()}
          disabled={uploading}
          title="Upload image directly to Cloudflare R2"
        >
          {uploading ? (
            <>
              <Loader2 size={14} className="spin-icon" />
              <span>अपलोडिंग {uploadProgress > 0 ? `${uploadProgress}%` : '…'}</span>
            </>
          ) : (
            <>
              <Upload size={14} />
              <span>आइकन अपलोड करें (Upload)</span>
            </>
          )}
        </button>

        {/* R2 Library picker button */}
        <button
          type="button"
          className="admin-pill-link"
          onClick={() => setPickerOpen(true)}
          title="Choose from Cloudflare R2 Media Library"
        >
          <FolderUp size={14} />
          <span>R2 लाइब्रेरी से चुनें</span>
        </button>

        {/* Clear button if value exists */}
        {value ? (
          <button
            type="button"
            className="admin-btn-secondary is-danger icon-btn-clear"
            onClick={() => onChange('')}
            title="Remove custom icon and revert to default"
          >
            <Trash2 size={13} />
            <span>हटाएं (Remove)</span>
          </button>
        ) : null}
      </div>

      {/* URL input field */}
      <div className="cms-inline-add" style={{ marginTop: 6, marginBottom: 8 }}>
        <input
          id={id}
          type="url"
          placeholder={placeholder}
          value={value || ''}
          onChange={(e) => onChange(e.target.value)}
        />
        {value ? (
          <a
            href={value}
            target="_blank"
            rel="noopener noreferrer"
            className="admin-icon-btn"
            title="Open current URL in new tab"
            aria-label={`Open ${label}`}
          >
            <ExternalLink size={14} />
          </a>
        ) : null}
      </div>

      {/* Feedback Messages */}
      {errorMessage ? (
        <div className="icon-error-banner" role="alert">
          <span>{errorMessage}</span>
          <button type="button" onClick={() => setErrorMessage('')} aria-label="Dismiss error">
            <X size={13} />
          </button>
        </div>
      ) : null}

      {successNotice ? (
        <div className="icon-success-banner" role="status">
          <Check size={13} />
          <span>आइकन सफलतापूर्वक अपलोड होकर सेट हो गया है!</span>
        </div>
      ) : null}

      {/* Live Previews */}
      <div className="icon-preview-box">
        {previewType === 'favicon' ? (
          <div className="favicon-tab-mockup" title="Browser Tab Live Preview">
            <div className="browser-mockup-header">
              <span className="browser-dot dot-red" />
              <span className="browser-dot dot-yellow" />
              <span className="browser-dot dot-green" />
              <div className="browser-tab-chip">
                {value ? (
                  <img
                    src={value}
                    alt="Favicon preview"
                    className="mockup-favicon-img"
                    onError={(e) => {
                      e.target.style.display = 'none'
                    }}
                  />
                ) : (
                  <Globe size={13} className="mockup-default-icon" />
                )}
                <span className="mockup-tab-title">{siteName || 'Swadhyay'} · Home</span>
                <span className="mockup-tab-close">×</span>
              </div>
            </div>
            <div className="mockup-caption">
              <strong>ब्राउज़र टैब प्रिव्यू:</strong> कंप्यूटर व मोबाइल ब्राउज़र के टैब और बुकमार्क में यह आइकन इसी तरह दिखेगा।
            </div>
          </div>
        ) : previewType === 'pwa' ? (
          <div className="pwa-mobile-mockup" title="Mobile App Icon Live Preview">
            <div className="mobile-homescreen-container">
              <div className="mobile-homescreen-row">
                <div className="pwa-app-icon-wrapper">
                  <div className="pwa-app-squircle">
                    {value ? (
                      <img
                        src={value}
                        alt="PWA Mobile App Icon"
                        className="pwa-icon-img"
                        onError={(e) => {
                          e.target.style.display = 'none'
                        }}
                      />
                    ) : (
                      <div className="pwa-icon-fallback">
                        <Smartphone size={28} />
                      </div>
                    )}
                  </div>
                  <span className="pwa-app-name">{siteName || 'Swadhyay'}</span>
                </div>
              </div>
            </div>
            <div className="mockup-caption">
              <strong>मोबाइल ऐप आइकन प्रिव्यू:</strong> जब छात्र मोबाइल पर <em>"Add to Home Screen"</em> या ऐप इंस्टॉल करेंगे, तो उनके स्मार्टफोन पर यह ऐप आइकन की तरह दिखेगा।
            </div>
          </div>
        ) : (
          <div className="logo-preview-box">
            {value ? (
              <div className="logo-preview-surface">
                <img src={value} alt={label} className="preview-logo-img" />
              </div>
            ) : (
              <span className="cms-muted" style={{ fontSize: '0.82rem' }}>
                कोई लोगो सेट नहीं है (No custom image set)
              </span>
            )}
          </div>
        )}
      </div>

      {/* R2 Media Library Modal */}
      {pickerOpen ? (
        <div className="media-modal-backdrop" role="dialog" aria-modal="true">
          <div className="media-modal-card is-wide">
            <div className="admin-panel-head">
              <h2>Cloudflare R2 Media Library — {label}</h2>
              <button
                type="button"
                className="admin-icon-btn"
                onClick={() => setPickerOpen(false)}
                aria-label="Close media picker"
              >
                <X size={16} />
              </button>
            </div>
            <MediaLibrary
              compact
              onSelectMedia={(item) => {
                onChange(item.url)
                setPickerOpen(false)
              }}
            />
          </div>
        </div>
      ) : null}
    </div>
  )
}
