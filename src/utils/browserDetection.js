/**
 * Browser & environment detection utilities for auth and webview handling.
 */

export function isInAppBrowser() {
  if (typeof navigator === 'undefined') return false
  const ua = navigator.userAgent || navigator.vendor || window.opera || ''
  // Common in-app browser user agents:
  // Telegram, WhatsApp, Instagram, Facebook (FBAN/FBAV), Line, Twitter, WeChat, etc.
  return /FBAN|FBAV|Instagram|Line|Twitter|Telegram|WhatsApp|BytedanceWebview|musical_ly|Snapchat|MicroMessenger/i.test(ua)
}

export function isAndroid() {
  if (typeof navigator === 'undefined') return false
  return /android/i.test(navigator.userAgent || '')
}

export function isIOS() {
  if (typeof navigator === 'undefined') return false
  return /iPad|iPhone|iPod/.test(navigator.userAgent || '') || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
}

export function mapAuthErrorMessage(code, rawMessage = '', messages = {}) {
  switch (code) {
    case 'auth/unauthorized-domain':
      return 'यह डोमेन Firebase Console में अधिकृत (Authorized) नहीं है।'
    case 'auth/network-request-failed':
      return 'नेटवर्क कनेक्शन की समस्या है। कृपया इंटरनेट कनेक्शन जाँचें।'
    case 'auth/popup-blocked':
      return 'ब्राउज़र ने पॉपअप विंडो ब्लॉक कर दी है। कृपया ऊपर एड्रेस बार में पॉपअप (Pop-ups) की अनुमति दें या पुनः प्रयास करें।'
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return ''
    case 'auth/operation-not-supported-in-this-environment':
      return 'वर्तमान ब्राउज़र या इन-ऐप वातावरण में Google लॉगिन समर्थित नहीं है। कृपया Chrome या Safari ब्राउज़र का उपयोग करें।'
    case 'auth/user-disabled':
      return 'यह खाता निष्क्रिय या प्रतिबंधित (Disabled) कर दिया गया है। सहायता से संपर्क करें।'
    case 'auth/internal-error':
      return 'लॉगिन में तकनीकी समस्या आई (कुकीज़ या स्टोरेज प्रतिबंधित हो सकते हैं)। कृपया सामान्य ब्राउज़र विंडो में पुनः प्रयास करें।'
    case 'auth/account-exists-with-different-credential':
      return 'इस ईमेल से जुड़ा खाता किसी अन्य माध्यम से पहले से मौजूद है।'
    case 'auth/timeout':
      return 'लॉगिन अनुरोध का समय समाप्त (Timeout) हो गया। कृपया पुनः प्रयास करें।'
    case 'auth/web-storage-unsupported':
      return 'ब्राउज़र कुकीज़ या स्टोरेज बंद है। कृपया सामान्य ब्राउज़र मोड में कुकीज़ सक्षम करें।'
    default:
      return messages.authError || rawMessage || 'Google से लॉगिन नहीं हो सका। कृपया पुनः प्रयास करें।'
  }
}
