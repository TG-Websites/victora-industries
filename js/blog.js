/* ==========================================================================
   Victora – CSR blog helpers (shared by csr.html and blog-post.html)
   Blogs come from the Victora blog API. Only Published posts are shown.
   ========================================================================== */
(function () {
  var API_BASE = 'https://victoraserver1.onrender.com/api';
  var PLACEHOLDER = 'images/csr/csr-main.jpg';

  function esc(t) {
    return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  // Full URL for an image path from the API (absolute URLs are kept as they are).
  function imgUrl(path) {
    if (!path) return PLACEHOLDER;
    if (/^https?:\/\//i.test(path)) return path;
    return API_BASE.replace(/\/api\/?$/, '') + (path.charAt(0) === '/' ? '' : '/') + path;
  }

  // Plain text of the CMS HTML (paragraph breaks become spaces).
  function htmlText(html) {
    var doc = new DOMParser().parseFromString(String(html || '').replace(/<\/(p|li|h\d|div|blockquote)>/gi, '$& '), 'text/html');
    return (doc.body.textContent || '').replace(/ /g, ' ').replace(/\s+/g, ' ').trim();
  }

  // Titles are sometimes pasted from WhatsApp as *bold*; drop the stray asterisks.
  function cleanTitle(t) { return String(t || '').replace(/^[\s*]+|[\s*]+$/g, ''); }

  function words(text, count) {
    var w = String(text || '').split(/\s+/).filter(Boolean);
    return w.length <= count ? w.join(' ') : w.slice(0, count).join(' ') + '…';
  }

  function chars(text, count) {
    text = String(text || '').trim();
    return text.length > count ? text.slice(0, count).trim() + '…' : text;
  }

  function fmtDate(d, style) {
    var x = new Date(d);
    if (isNaN(x)) return '';
    return x.toLocaleDateString('en-IN', { day: 'numeric', month: style === 'long' ? 'long' : 'short', year: 'numeric' });
  }

  function readTime(plain) {
    return Math.max(1, Math.round(String(plain || '').split(/\s+/).filter(Boolean).length / 200)) + ' min read';
  }

  function postUrl(slug) { return 'blog-post.html?slug=' + encodeURIComponent(slug); }

  // Turn an API blog into what the pages need.
  function mapBlog(b) {
    var plain = htmlText(b.content);
    var featured = b.featuredImage ? imgUrl(b.featuredImage) : '';
    var images = (Array.isArray(b.images) ? b.images : []).filter(Boolean).map(imgUrl);
    var all = [];
    [featured].concat(images).forEach(function (u) { if (u && all.indexOf(u) === -1) all.push(u); });
    return {
      id: b._id,
      slug: String(b.slug || b._id),
      title: cleanTitle(b.title),
      category: b.category || 'Stories',
      author: (b.author && b.author.name) || 'Admin',
      createdAt: b.createdAt,
      date: fmtDate(b.createdAt),
      dateLong: fmtDate(b.createdAt, 'long'),
      readTime: readTime(plain),
      plain: plain,
      excerpt: chars((b.metaDescription || '').trim() || plain, 140),
      image: all[0] || PLACEHOLDER,
      images: all,
      content: b.content || '',
      status: b.status,
      url: postUrl(String(b.slug || b._id))
    };
  }

  /* Keep only simple, safe formatting from the CMS HTML:
     no scripts, styles, iframes, inline styles or event handlers. */
  var ALLOWED = { P: 1, BR: 1, STRONG: 1, B: 1, EM: 1, I: 1, U: 1, S: 1, UL: 1, OL: 1, LI: 1, H2: 1, H3: 1, H4: 1,
    BLOCKQUOTE: 1, A: 1, IMG: 1, HR: 1, PRE: 1, CODE: 1, TABLE: 1, THEAD: 1, TBODY: 1, TR: 1, TH: 1, TD: 1 };
  var DROP = /^(SCRIPT|STYLE|IFRAME|OBJECT|EMBED|NOSCRIPT|TEMPLATE|SVG|MATH|FORM|INPUT|BUTTON|SELECT|TEXTAREA)$/i;

  function sanitize(html) {
    var src = new DOMParser().parseFromString(String(html || ''), 'text/html').body;
    var out = document.createElement('div');
    (function walk(from, to) {
      Array.prototype.forEach.call(from.childNodes, function (n) {
        if (n.nodeType === 3) { // text; &nbsp; would stop long lines from wrapping
          to.appendChild(document.createTextNode(n.textContent.replace(/ /g, ' ')));
          return;
        }
        if (n.nodeType !== 1 || DROP.test(n.tagName)) return;
        var tag = n.tagName.toUpperCase();
        if (tag === 'H1') tag = 'H2';
        if (!ALLOWED[tag]) { walk(n, to); return; }
        var el = document.createElement(tag);
        if (tag === 'A') {
          var h = n.getAttribute('href') || '';
          if (/^(https?:|mailto:|tel:)/i.test(h)) { el.href = h; el.target = '_blank'; el.rel = 'noopener noreferrer'; }
        }
        if (tag === 'IMG') {
          var u = n.getAttribute('src') || '';
          if (!/^https?:\/\//i.test(u)) return;
          el.src = u; el.alt = n.getAttribute('alt') || ''; el.loading = 'lazy';
        }
        walk(n, el);
        if (tag === 'P' && !el.textContent.trim() && !el.querySelector('img')) return; // drop empty paragraphs
        to.appendChild(el);
      });
    })(src, out);
    return out.innerHTML;
  }

  function getJson(path) {
    return fetch(API_BASE + path, { headers: { Accept: 'application/json' } }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (json) {
        if (!res.ok) { var e = new Error(json.message || 'HTTP ' + res.status); e.status = res.status; throw e; }
        return json;
      });
    });
  }

  // Published blogs, newest first. opts: { category, limit }
  function fetchBlogs(opts) {
    opts = opts || {};
    var q = 'status=Published&limit=' + (opts.limit || 100) + '&sortBy=createdAt&order=desc';
    if (opts.category) q += '&category=' + encodeURIComponent(opts.category);
    return getJson('/blogs?' + q).then(function (json) { return (json.data || []).map(mapBlog); });
  }

  // One published blog by slug; resolves to null when it does not exist or is not published.
  function fetchBlog(slug) {
    return getJson('/blogs/' + encodeURIComponent(slug)).then(function (json) {
      var post = json.data ? mapBlog(json.data) : null;
      return post && (!post.status || post.status === 'Published') ? post : null;
    }, function (err) {
      if (err.status === 404) return null;
      throw err;
    });
  }

  window.VictoraBlog = {
    PLACEHOLDER: PLACEHOLDER, esc: esc, imgUrl: imgUrl, htmlText: htmlText, words: words,
    fmtDate: fmtDate, postUrl: postUrl, sanitize: sanitize, fetchBlogs: fetchBlogs, fetchBlog: fetchBlog
  };
})();
