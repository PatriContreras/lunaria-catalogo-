import './style.css';
import { supabase } from './lib/supabase.js';
const initialData = {
  settings: { instagram: 'https://www.instagram.com/', email: '', intro: 'Pendientes artesanales para quienes prefieren salirse de lo de siempre.', slogan: 'Pendientes de otro planeta' },
  collections: [
    { id: 'mineral', name: 'Mineral', description: 'Texturas, matices y pequeños universos inspirados en la naturaleza.', visible: true, order: 1 },
    { id: 'summer', name: 'Summer Vibes', description: 'Color, luz y energía para llevar el verano contigo.', visible: true, order: 2 },
    { id: 'atelier', name: 'Piezas especiales', description: 'Diseños experimentales y piezas que no encajan en ninguna etiqueta.', visible: true, order: 3 }
  ],
  products: []
};
let data = structuredClone(initialData);
let session = null;
let isAdmin = false;
let activeCollection = 'all';
let activeAvailability = 'all';
let searchTerm = '';
let sortBy = 'featured';
let selectedProduct = null;
let adminOpen = false;
let adminMode = new URLSearchParams(window.location.search).get('admin') === '1' || window.location.hash === '#lunaria-admin';
if (window.location.hash === '#lunaria-admin') {
  const adminUrl = new URL(window.location.href);
  adminUrl.hash = '';
  adminUrl.searchParams.set('admin', '1');
  window.history.replaceState(null, '', adminUrl.pathname + adminUrl.search);
}
let adminTab = 'products';
let editingProduct = null;
let editingCollection = null;
let toastTimer;

function mapCollection(row) {
  return { id: row.id, name: row.name, description: row.description || '', coverImage: row.cover_image || '', visible: row.is_visible, order: row.display_order };
}
function mapProduct(row) {
  return { id: row.id, name: row.name, description: row.description || '', price: Number(row.price) || 0,
    collectionId: row.collection_id || '', materials: row.materials || '', status: row.status,
    images: Array.isArray(row.images) ? row.images : [], featured: row.featured,
    published: row.published, order: row.display_order, createdAt: new Date(row.created_at).getTime() };
}
async function loadData(includePrivate = false) {
  const [collectionsRes, productsRes, settingsRes] = await Promise.all([
    supabase.from('collections').select('*').order('display_order'),
    supabase.from('products').select('*').order('created_at', { ascending: false }),
    supabase.from('brand_settings').select('*').eq('id', 1).maybeSingle()
  ]);
  for (const result of [collectionsRes, productsRes, settingsRes]) {
    if (result.error) throw result.error;
  }
  data.collections = (collectionsRes.data || []).map(mapCollection);
  data.products = (productsRes.data || []).map(mapProduct);
  if (!data.collections.length && includePrivate) {
    const seed = initialData.collections.map((c, i) => ({ id: crypto.randomUUID(), name: c.name, description: c.description, display_order: i + 1, is_visible: true }));
    const { error } = await supabase.from('collections').insert(seed);
    if (error) throw error;
    data.collections = seed.map(mapCollection);
  }
  if (settingsRes.data) {
    const row = settingsRes.data;
    data.settings = { intro: row.intro || initialData.settings.intro, slogan: row.slogan || initialData.settings.slogan,
      instagram: row.instagram_url || 'https://www.instagram.com/', email: row.contact_email || '' };
  } else {
    data.settings = structuredClone(initialData.settings);
  }
}
async function saveData() {
  const collections = data.collections.map(c => ({ id: c.id, name: c.name, description: c.description, cover_image: c.coverImage || null, display_order: c.order || 0, is_visible: c.visible !== false }));
  const products = data.products.map(p => ({ id: p.id, name: p.name, description: p.description || '', price: p.price || 0,
    collection_id: p.collectionId || null, materials: p.materials || '', status: p.status || 'available',
    images: p.images || [], featured: !!p.featured, published: p.published !== false, display_order: p.order || 0,
    updated_at: new Date().toISOString() }));
  if (collections.length) {
    const { error } = await supabase.from('collections').upsert(collections);
    if (error) throw error;
  }
  if (products.length) {
    const { error } = await supabase.from('products').upsert(products);
    if (error) throw error;
  }
  const { error: settingsError } = await supabase.from('brand_settings').upsert({
    id: 1, intro: data.settings.intro, slogan: data.settings.slogan,
    instagram_url: data.settings.instagram, contact_email: data.settings.email
  });
  if (settingsError) throw settingsError;
}
async function uploadProductImages(files, productId, existing = []) {
  const urls = [...existing];
  for (const file of files) {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) throw new Error('Formato de imagen no permitido.');
    if (file.size > 5 * 1024 * 1024) throw new Error('Cada imagen debe ocupar como máximo 5 MB.');
    const safeName = file.name.toLowerCase().replace(/[^a-z0-9.-]+/g, '-');
    const path = `${productId}/${crypto.randomUUID()}-${safeName}`;
    const { error } = await supabase.storage.from('lunaria-products').upload(path, file, { cacheControl: '3600', upsert: false });
    if (error) throw error;
    const { data: publicData } = supabase.storage.from('lunaria-products').getPublicUrl(path);
    urls.push(publicData.publicUrl);
  }
  return urls;
}
function showLogin() {
  document.body.insertAdjacentHTML('beforeend', `<div class="form-backdrop" id="login-backdrop"><form class="edit-form" id="login-form" style="max-width:440px"><div class="form-heading"><div><p class="eyebrow">LUNARIA STUDIO</p><h3>Acceso privado</h3></div><button type="button" class="icon-button" id="close-login" aria-label="Cerrar">${icon('close')}</button></div><p>Inicia sesión para administrar tu catálogo.</p><label>Email<input name="email" type="email" required autocomplete="username"></label><label>Contraseña<input name="password" type="password" required autocomplete="current-password"></label><button type="button" class="text-button" id="forgot-password">¿Has olvidado tu contraseña?</button><p class="login-error" id="login-error" role="alert"></p><div class="form-actions"><button type="button" class="button-secondary" id="cancel-login">Cancelar</button><button type="submit" class="button-primary">Entrar</button></div></form></div>`);
  document.querySelector('#login-form input[name="email"]')?.focus();
  document.querySelector('#login-backdrop')?.addEventListener('click',e=>{if(e.target.id==='login-backdrop'){document.querySelector('#login-backdrop')?.remove();}});
}
function showRecoveryRequest() {
 const backdrop=document.querySelector('#login-backdrop');
 if(!backdrop)return;
 backdrop.innerHTML=`<form class="edit-form" id="recovery-request-form" style="max-width:440px"><div class="form-heading"><div><p class="eyebrow">LUNARIA STUDIO</p><h3>Recuperar contraseña</h3></div><button type="button" class="icon-button" id="close-login" aria-label="Cerrar">${icon('close')}</button></div><p>Introduce el email de tu cuenta administradora y te enviaremos un enlace para crear una contraseña nueva.</p><label>Email<input name="email" type="email" required autocomplete="email"></label><p class="login-error" id="login-error" role="alert"></p><div class="form-actions"><button type="button" class="button-secondary" id="back-to-login">Volver</button><button type="submit" class="button-primary">Enviar enlace</button></div></form>`;
 backdrop.querySelector('input[name="email"]')?.focus();
}
function showSetNewPassword() {
 document.querySelector('#password-reset-backdrop')?.remove();
 document.body.insertAdjacentHTML('beforeend', `<div class="form-backdrop" id="password-reset-backdrop"><form class="edit-form" id="set-new-password-form" style="max-width:440px"><div class="form-heading"><div><p class="eyebrow">LUNARIA STUDIO</p><h3>Nueva contraseña</h3></div></div><p>Elige una contraseña nueva para tu cuenta administradora.</p><label>Nueva contraseña<input name="password" type="password" required minlength="8" autocomplete="new-password"></label><label>Repite la contraseña<input name="confirmPassword" type="password" required minlength="8" autocomplete="new-password"></label><p class="login-error" id="password-reset-error" role="alert"></p><div class="form-actions"><button type="submit" class="button-primary">Guardar contraseña</button></div></form></div>`);
 document.querySelector('#set-new-password-form input[name="password"]')?.focus();
}
async function verifyAdmin() {
  const { data: result, error } = await supabase.from('admin_users').select('user_id').eq('user_id', session.user.id).maybeSingle();
  if (error) throw error;
  return !!result;
}
function esc(value='') { return String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function money(value) { return new Intl.NumberFormat('es-ES',{style:'currency',currency:'EUR'}).format(Number(value)||0); }
function collectionName(id) { return data.collections.find(c=>c.id===id)?.name || 'Sin colección'; }
function toast(message) { const el=document.querySelector('#toast'); if(!el)return; el.textContent=message; el.classList.add('show'); clearTimeout(toastTimer); toastTimer=setTimeout(()=>el.classList.remove('show'),2600); }
function icon(name) {
 const paths={search:'<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',arrow:'<path d="M5 12h14M13 6l6 6-6 6"/>',close:'<path d="m18 6-12 12M6 6l12 12"/>',plus:'<path d="M12 5v14M5 12h14"/>',instagram:'<rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><path d="M17.5 6.5h.01"/>',edit:'<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z"/>',trash:'<path d="M3 6h18M8 6V4h8v2m3 0-1 14H6L5 6m4 4v6m6-6v6"/>',image:'<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/>',menu:'<path d="M4 7h16M4 12h16M4 17h16"/>'};
 return `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${paths[name]||''}</svg>`;
}
function productImage(product, compact=false) {
  if (product.images?.length) return `<img src="${product.images[0]}" alt="${esc(product.alt || product.name)}" loading="lazy">`;
  return `<div class="photo-placeholder ${compact?'compact':''}" aria-label="Fotografía pendiente de añadir"><span class="placeholder-mark">L</span><span>Fotografía pendiente</span></div>`;
}
function visibleProducts() {
  let items=data.products.filter(p=>p.published!==false);
  if(activeCollection!=='all') items=items.filter(p=>p.collectionId===activeCollection);
  if(activeAvailability!=='all') items=items.filter(p=>p.status===activeAvailability);
  if(searchTerm.trim()) items=items.filter(p=>p.name.toLowerCase().includes(searchTerm.toLowerCase()) || (p.description||'').toLowerCase().includes(searchTerm.toLowerCase()));
  if(sortBy==='price-asc') items.sort((a,b)=>a.price-b.price);
  if(sortBy==='price-desc') items.sort((a,b)=>b.price-a.price);
  if(sortBy==='newest') items.sort((a,b)=>(b.createdAt||0)-(a.createdAt||0));
  if(sortBy==='featured') items.sort((a,b)=>(b.featured?1:0)-(a.featured?1:0));
  return items;
}
function statusLabel(status) { return ({available:'Disponible',reserved:'Reservado',sold:'Agotado'})[status] || 'Disponible'; }
function renderHeader() {
 return `<header class="site-header"><a class="brand" href="#inicio" aria-label="Lunaria, inicio"><img src="/assets/lunaria-logo.png" alt="Lunaria — Pendientes de otro planeta"></a><nav class="main-nav" aria-label="Navegación principal"><a href="#catalogo">Catálogo</a><a href="#colecciones">Colecciones</a><a href="#marca">La marca</a></nav><div class="header-actions">${adminMode?'<button class="admin-entry" id="open-admin">Administrar</button>':''}<a class="instagram-link" href="https://www.instagram.com/lunaria.craft.studio?jplx=MTYxYmliZXVhb2F4cg%3D%3D&utm_source=qr" target="_blank" rel="noreferrer" aria-label="Instagram de Lunaria">${icon('instagram')}</a><button class="mobile-menu" id="mobile-menu" aria-label="Abrir navegación" aria-expanded="false">${icon('menu')}</button></div></header>`;
}
function renderCollectionCards() {
 const collections=data.collections.filter(c=>c.visible!==false).sort((a,b)=>(a.order||0)-(b.order||0));
 if(!collections.length) return '<p class="empty-note">Pronto habrá nuevas colecciones.</p>';
 return collections.map((c,i)=>`<button class="collection-card collection-tone-${i%3}" data-collection="${esc(c.id)}"><span class="collection-index">0${i+1}</span><span class="collection-title">${esc(c.name)}</span><span class="collection-description">${esc(c.description||'Descubre sus diseños.')}</span><span class="collection-arrow">${icon('arrow')}</span></button>`).join('');
}
function renderProductCard(p) {
 return `<article class="product-card"><button class="product-open" data-product="${esc(p.id)}" aria-label="Ver detalles de ${esc(p.name)}">${productImage(p)}<span class="product-badges">${p.featured?'<span class="badge-featured">Favorito Lunaria</span>':''}<span class="status-badge status-${esc(p.status)}">${statusLabel(p.status)}</span></span></button><div class="product-meta"><div><p class="product-collection">${esc(collectionName(p.collectionId))}</p><h3><button data-product="${esc(p.id)}">${esc(p.name)}</button></h3></div><span class="product-price">${money(p.price)}</span></div></article>`;
}
function renderCatalog() {
 const items=visibleProducts();
 const collectionOptions=[{id:'all',name:'Todos'} ,...data.collections.filter(c=>c.visible!==false).map(c=>({id:c.id,name:c.name}))];
 return `<section class="catalog-section section-wrap" id="catalogo"><div class="section-heading"><div><p class="eyebrow">HECHOS A MANO, UNO A UNO</p><h2>Encuentra tu <span>próximo favorito.</span></h2></div><p class="section-side-note">Piezas con personalidad propia.<br>Diseñadas para salir de lo común.</p></div><div class="catalog-controls"><div class="collection-filters" aria-label="Filtrar por colección">${collectionOptions.map(c=>`<button class="filter-chip ${activeCollection===c.id?'active':''}" data-filter-collection="${esc(c.id)}" aria-pressed="${activeCollection===c.id}">${esc(c.name)}</button>`).join('')}</div><div class="filter-tools"><label class="search-box">${icon('search')}<span class="sr-only">Buscar pendientes</span><input id="search-input" type="search" placeholder="Buscar un diseño…" value="${esc(searchTerm)}"></label><label class="select-wrap"><span class="sr-only">Ordenar catálogo</span><select id="sort-select"><option value="featured" ${sortBy==='featured'?'selected':''}>Destacados</option><option value="newest" ${sortBy==='newest'?'selected':''}>Más recientes</option><option value="price-asc" ${sortBy==='price-asc'?'selected':''}>Precio: menor a mayor</option><option value="price-desc" ${sortBy==='price-desc'?'selected':''}>Precio: mayor a menor</option></select></label><label class="select-wrap availability-select"><span class="sr-only">Disponibilidad</span><select id="availability-select"><option value="all">Disponibilidad</option><option value="available" ${activeAvailability==='available'?'selected':''}>Disponibles</option><option value="reserved" ${activeAvailability==='reserved'?'selected':''}>Reservados</option><option value="sold" ${activeAvailability==='sold'?'selected':''}>Agotados</option></select></label></div></div><div class="product-grid" id="product-grid">${items.length?items.map(renderProductCard).join(''):'<div class="empty-catalog"><span class="empty-orbit">✳</span><h3>Este espacio está esperando nuevos diseños.</h3><p>Estamos preparando las próximas piezas de Lunaria. Vuelve pronto para descubrirlas.</p><button class="text-button" id="clear-filters">Ver todo el catálogo</button></div>'}</div><p class="results-count">${items.length} ${items.length===1?'diseño':'diseños'} ${items.length===1?'encontrado':'encontrados'}</p></section>`;
}
function renderHome() {
 const featured=data.products.filter(p=>p.published!==false&&p.featured).slice(0,3);
 return `${renderHeader()}<main><section class="hero section-wrap" id="inicio"><div class="hero-copy"><p class="eyebrow"><span class="eyebrow-dot"></span> ARTESANÍA CON PERSONALIDAD</p><h1>Pendientes <em>de otro planeta.</em></h1><p class="hero-intro">${esc(data.settings.intro)}</p><div class="hero-actions"><a class="button-primary" href="#catalogo">Explorar pendientes ${icon('arrow')}</a><a class="button-text" href="#colecciones">Descubrir colecciones</a></div><div class="hero-footnote"><span class="handmade-star" aria-hidden="true">✦</span><span>Diseñados y elaborados a mano<br>con mucho mimo y un punto de locura.</span></div></div><div class="hero-art" aria-label="Universo visual de Lunaria"><div class="hero-orbit orbit-one"></div><div class="hero-orbit orbit-two"></div><div class="hero-sun"></div><div class="hero-sticker">OTRA<br>ÓRBITA,<br>OTRA FORMA<br>DE SER.</div><div class="hero-caption">LUNARIA STUDIO <span>✳</span> PIEZAS ARTESANALES</div></div></section><section class="collections-section section-wrap" id="colecciones"><div class="section-heading"><div><p class="eyebrow">UN UNIVERSO DE ESTILOS</p><h2>Cada colección,<br><span>su propio mundo.</span></h2></div><p class="section-side-note">Explora diseños con diferentes<br>formas, colores y maneras de ser.</p></div><div class="collection-grid">${renderCollectionCards()}</div></section>${featured.length?`<section class="featured-section section-wrap"><div class="section-heading"><div><p class="eyebrow">SELECCIÓN LUNARIA</p><h2>Un flechazo <span>puede empezar aquí.</span></h2></div><a class="button-text" href="#catalogo">Ver todos los pendientes ${icon('arrow')}</a></div><div class="product-grid featured-grid">${featured.map(renderProductCard).join('')}</div></section>`:''}${renderCatalog()}<section class="brand-section section-wrap" id="marca"><div class="brand-mark" aria-hidden="true"><span>✦</span></div><div class="brand-copy"><p class="eyebrow">QUIÉNES SOMOS</p><h2>Piezas pequeñas para grandes personalidades.<br><span class="brand-subtitle">Pendientes artesanales, hechos a mano.</span></h2><p>Lunaria es una marca independiente de pendientes hechos a mano en arcilla polimérica. Cada diseño se crea pieza a pieza, combinando formas, colores y técnicas para dar vida a accesorios originales, con carácter y alejados de lo convencional.</p><p class="brand-signature">${esc(data.settings.slogan)}</p></div></section></main>${renderFooter()}`;
}
function renderFooter() { return `<footer class="site-footer"><div class="footer-top"><img src="/assets/1.png" alt="Lunaria — Pendientes de otro planeta"><p>Piezas pequeñas para grandes personalidades.</p><a class="footer-instagram" href="https://www.instagram.com/lunaria.craft.studio?jplx=MTYxYmliZXVhb2F4cg%3D%3D&utm_source=qr" target="_blank" rel="noreferrer">Instagram ${icon('arrow')}</a></div><div class="footer-bottom"><span>© ${new Date().getFullYear()} Lunaria. Hecho a mano, en nuestro pequeño planeta.</span><div><a href="#marca">La marca</a><a href="mailto:${esc(data.settings.email)}">Contacto</a><a href="#privacidad" id="privacy-link">Privacidad</a></div></div></footer>`; }
function renderProductModal(product) {
 const p=product; if(!p)return '';
 return `<div class="modal-backdrop" id="product-backdrop"><section class="product-modal" role="dialog" aria-modal="true" aria-labelledby="modal-title"><button class="modal-close" id="close-product" aria-label="Cerrar">${icon('close')}</button><div class="modal-gallery">${p.images?.length?`<img class="modal-main-image" id="modal-main-image" src="${p.images[0]}" alt="${esc(p.alt||p.name)}">`:productImage(p)}</div><div class="modal-details"><p class="eyebrow">${esc(collectionName(p.collectionId))}</p><h2 id="modal-title">${esc(p.name)}</h2><p class="modal-price">${money(p.price)}</p><span class="status-badge status-${esc(p.status)}">${statusLabel(p.status)}</span><p class="modal-description">${esc(p.description||'Una pieza artesanal de Lunaria, elaborada a mano.')}</p>${p.materials?`<p class="modal-materials"><strong>Materiales:</strong> ${esc(p.materials)}</p>`:''}${p.status==='available'?`<a class="button-primary contact-button" href="${contactUrl(p)}" target="_blank" rel="noreferrer">Me interesa este diseño ${icon('arrow')}</a>`:p.status==='sold'?'<p class="unavailable-note">Esta pieza ya ha encontrado su nuevo hogar.</p>':'<p class="unavailable-note">Esta pieza está reservada temporalmente.</p>'}<p class="handmade-note">Cada pieza está hecha a mano y puede presentar pequeñas variaciones que la hacen única.</p></div></section></div>`;
}
function contactUrl(p) { const msg=encodeURIComponent(`¡Hola! Me interesa el pendiente ${p.name} de Lunaria. ¿Podrías darme más información?`); const email=data.settings.email; return email?`mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent('Consulta sobre '+p.name)}&body=${msg}`:`https://wa.me/?text=${msg}`; }
function adminPanel() {
 const products=data.products;
 const collections=data.collections;
 return `<div class="admin-overlay" id="admin-overlay"><section class="admin-panel" role="dialog" aria-modal="true" aria-labelledby="admin-title"><header class="admin-header"><div><p class="eyebrow">LUNARIA STUDIO</p><h2 id="admin-title">Administrar catálogo</h2></div><button class="modal-close" id="close-admin" aria-label="Cerrar administración">${icon('close')}</button></header><div class="demo-warning"><strong>Catálogo conectado</strong><span>Los cambios se guardan en tu base de datos de Lunaria.</span><button type="button" class="button-secondary small" id="sign-out">Cerrar sesión</button></div><div class="admin-stats"><div><strong>${products.length}</strong><span>Productos</span></div><div><strong>${products.filter(p=>p.status==='available').length}</strong><span>Disponibles</span></div><div><strong>${products.filter(p=>p.status==='reserved').length}</strong><span>Reservados</span></div><div><strong>${products.filter(p=>p.status==='sold').length}</strong><span>Agotados</span></div></div><div class="admin-tabs" role="tablist"><button role="tab" aria-selected="${adminTab==='products'}" class="${adminTab==='products'?'active':''}" data-admin-tab="products">Productos</button><button role="tab" aria-selected="${adminTab==='collections'}" class="${adminTab==='collections'?'active':''}" data-admin-tab="collections">Colecciones</button><button role="tab" aria-selected="${adminTab==='settings'}" class="${adminTab==='settings'?'active':''}" data-admin-tab="settings">Marca</button></div><div class="admin-content">${adminTab==='products'?renderAdminProducts():adminTab==='collections'?renderAdminCollections():renderAdminSettings()}</div></section></div>`;
}
function renderAdminProducts() { return `<div class="admin-content-head"><div><h3>Tus pendientes</h3><p>Gestiona las piezas que aparecen en el catálogo.</p></div><button class="button-primary small" id="add-product">${icon('plus')} Añadir pendiente</button></div>${data.products.length?`<div class="admin-list">${data.products.map(p=>`<div class="admin-row"><div class="admin-thumb">${productImage(p,true)}</div><div class="admin-row-main"><strong>${esc(p.name)}</strong><span>${esc(collectionName(p.collectionId))} · ${money(p.price)} · ${statusLabel(p.status)}</span><small>${p.published===false?'Oculto en catálogo':'Publicado'}</small></div><button class="icon-button" data-edit-product="${esc(p.id)}" aria-label="Editar ${esc(p.name)}">${icon('edit')}</button><button class="icon-button danger" data-delete-product="${esc(p.id)}" aria-label="Eliminar ${esc(p.name)}">${icon('trash')}</button></div>`).join('')}</div>`:'<div class="admin-empty">Todavía no has añadido pendientes.<br>Empieza subiendo la fotografía de tu primera pieza.</div>'}`; }
function renderAdminCollections() { return `<div class="admin-content-head"><div><h3>Tus colecciones</h3><p>Organiza los diseños por estilo o universo.</p></div><button class="button-primary small" id="add-collection">${icon('plus')} Nueva colección</button></div><div class="admin-list">${data.collections.map(c=>`<div class="admin-row"><div class="collection-mini">✳</div><div class="admin-row-main"><strong>${esc(c.name)}</strong><span>${esc(c.description||'Sin descripción')}</span><small>${c.visible===false?'Oculta':'Visible'} · ${data.products.filter(p=>p.collectionId===c.id).length} productos</small></div><button class="icon-button" data-edit-collection="${esc(c.id)}" aria-label="Editar ${esc(c.name)}">${icon('edit')}</button><button class="icon-button danger" data-delete-collection="${esc(c.id)}" aria-label="Eliminar ${esc(c.name)}">${icon('trash')}</button></div>`).join('')}</div>`; }
function renderAdminSettings() { return `<form id="settings-form" class="admin-form"><label>Texto de presentación<textarea name="intro" rows="3">${esc(data.settings.intro)}</textarea></label><label>Eslogan<input name="slogan" value="${esc(data.settings.slogan)}"></label><label>Instagram (URL)<input name="instagram" type="url" value="${esc(data.settings.instagram)}"></label><label>Email de contacto<input name="email" type="email" value="${esc(data.settings.email)}" placeholder="hola@lunaria.es"></label><button class="button-primary small" type="submit">Guardar cambios</button></form>`; }
function renderProductForm(p=null) { const isEdit=!!p; return `<div class="form-backdrop" id="form-backdrop"><form class="edit-form" id="product-form"><div class="form-heading"><div><p class="eyebrow">${isEdit?'EDITAR DISEÑO':'NUEVA PIEZA'}</p><h3>${isEdit?'Editar pendiente':'Añadir pendiente'}</h3></div><button type="button" class="icon-button" id="close-form" aria-label="Cerrar">${icon('close')}</button></div><label>Nombre del modelo *<input name="name" required maxlength="70" value="${esc(p?.name||'')}" placeholder="Ej. Margarita"></label><div class="form-two"><label>Precio (€) *<input name="price" required type="number" min="0" step="0.01" value="${p?.price??''}" placeholder="18.00"></label><label>Colección<select name="collectionId"><option value="">Sin colección</option>${data.collections.map(c=>`<option value="${esc(c.id)}" ${p?.collectionId===c.id?'selected':''}>${esc(c.name)}</option>`).join('')}</select></label></div><label>Descripción<textarea name="description" rows="3" placeholder="Describe brevemente el diseño…">${esc(p?.description||'')}</textarea></label><label>Materiales<input name="materials" value="${esc(p?.materials||'')}" placeholder="Arcilla polimérica, acero inoxidable…"></label><label>Disponibilidad<select name="status"><option value="available" ${!p||p.status==='available'?'selected':''}>Disponible</option><option value="reserved" ${p?.status==='reserved'?'selected':''}>Reservado</option><option value="sold" ${p?.status==='sold'?'selected':''}>Vendido</option></select></label><label class="upload-label">Fotografías <span>PNG, JPG o WEBP. Puedes seleccionar varias.</span><input type="file" name="images" accept="image/png,image/jpeg,image/webp" multiple><div class="upload-preview" id="upload-preview">${p?.images?.map(src=>`<img src="${src}" alt="Fotografía actual">`).join('')||'<span>Las imágenes aparecerán aquí</span>'}</div></label><label class="check-label"><input type="checkbox" name="featured" ${p?.featured?'checked':''}> Destacar en la página de inicio</label><label class="check-label"><input type="checkbox" name="published" ${p?.published!==false?'checked':''}> Mostrar en el catálogo público</label><div class="form-actions"><button type="button" class="button-secondary" id="cancel-form">Cancelar</button><button type="submit" class="button-primary">Guardar pendiente</button></div></form></div>`; }
function renderCollectionForm(c=null) { return `<div class="form-backdrop" id="form-backdrop"><form class="edit-form" id="collection-form"><div class="form-heading"><div><p class="eyebrow">COLECCIONES</p><h3>${c?'Editar colección':'Nueva colección'}</h3></div><button type="button" class="icon-button" id="close-form" aria-label="Cerrar">${icon('close')}</button></div><label>Nombre *<input name="name" required value="${esc(c?.name||'')}"></label><label>Descripción<textarea name="description" rows="3">${esc(c?.description||'')}</textarea></label><label>Orden de aparición<input name="order" type="number" value="${c?.order??data.collections.length+1}"></label><label class="check-label"><input type="checkbox" name="visible" ${c?.visible!==false?'checked':''}> Mostrar en el catálogo</label><div class="form-actions"><button type="button" class="button-secondary" id="cancel-form">Cancelar</button><button type="submit" class="button-primary">Guardar colección</button></div></form></div>`; }
function showConfirm(title, message, confirmLabel='Confirmar') {
 return new Promise(resolve=>{
  document.querySelector('#confirm-backdrop')?.remove();
  document.body.insertAdjacentHTML('beforeend',`<div class="dialog-backdrop" id="confirm-backdrop"><section class="confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="confirm-title"><p class="eyebrow">LUNARIA STUDIO</p><h3 id="confirm-title">${esc(title)}</h3><p>${esc(message)}</p><div class="form-actions"><button type="button" class="button-secondary" id="confirm-cancel">Cancelar</button><button type="button" class="button-primary" id="confirm-accept">${esc(confirmLabel)}</button></div></section></div>`);
  const finish=value=>{document.querySelector('#confirm-backdrop')?.remove();resolve(value);};
  document.querySelector('#confirm-cancel').addEventListener('click',()=>finish(false),{once:true});
  document.querySelector('#confirm-accept').addEventListener('click',()=>finish(true),{once:true});
  document.querySelector('#confirm-backdrop').addEventListener('click',e=>{if(e.target.id==='confirm-backdrop')finish(false);},{once:true});
  document.querySelector('#confirm-cancel')?.focus();
 });
}
function showMessage(title,message) {
 document.querySelector('#confirm-backdrop')?.remove();
 document.body.insertAdjacentHTML('beforeend',`<div class="dialog-backdrop" id="confirm-backdrop"><section class="confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="confirm-title"><p class="eyebrow">LUNARIA STUDIO</p><h3 id="confirm-title">${esc(title)}</h3><p>${esc(message)}</p><div class="form-actions"><button type="button" class="button-primary" id="confirm-cancel">Entendido</button></div></section></div>`);
 document.querySelector('#confirm-cancel')?.focus();
}
function keepAdminUrl() {
 const url=new URL(window.location.href);
 if(url.searchParams.get('admin')!=='1'){url.searchParams.set('admin','1');window.history.replaceState(null,'',url.pathname+url.search+url.hash);}
}
function refreshAdmin() {
 const old=document.querySelector('#admin-overlay');
 if(old)old.remove();
 document.body.insertAdjacentHTML('beforeend',adminPanel());
 adminOpen=true;
 document.body.classList.add('no-scroll');
 const overlay=document.querySelector('#admin-overlay');
 requestAnimationFrame(()=>overlay?.classList.add('is-visible'));
 overlay?.addEventListener('click',e=>{if(e.target.id==='admin-overlay')closeAdmin();});
}
async function openAdmin() {
  keepAdminUrl();
  if (!session) { showLogin(); return; }
  try {
    isAdmin = await verifyAdmin();
    if (!isAdmin) { toast('Esta cuenta no tiene permisos de administración.'); await supabase.auth.signOut(); session = null; return; }
    await loadData(true);
    adminOpen=true; document.body.insertAdjacentHTML('beforeend',adminPanel()); document.body.classList.add('no-scroll'); const overlay=document.querySelector('#admin-overlay'); requestAnimationFrame(()=>overlay?.classList.add('is-visible')); document.querySelector('#close-admin')?.focus(); overlay?.addEventListener('click',e=>{if(e.target.id==='admin-overlay')closeAdmin();});
  } catch (error) { console.error(error); toast('No se pudo abrir la administración: ' + error.message); }
}
function closeAdmin() { const overlay=document.querySelector('#admin-overlay'); if(!overlay||overlay.classList.contains('is-closing'))return; overlay.classList.remove('is-visible'); overlay.classList.add('is-closing'); document.querySelector('#form-backdrop')?.remove(); adminOpen=false; window.setTimeout(()=>{overlay.remove();if(!document.querySelector('.modal-backdrop'))document.body.classList.remove('no-scroll');},300); }
function showProduct(id) { selectedProduct=data.products.find(p=>p.id===id); if(!selectedProduct)return; document.body.insertAdjacentHTML('beforeend',renderProductModal(selectedProduct)); document.body.classList.add('no-scroll'); const backdrop=document.querySelector('#product-backdrop'); requestAnimationFrame(()=>backdrop?.classList.add('is-visible')); document.querySelector('#close-product')?.focus(); }
function closeProduct() { const backdrop=document.querySelector('#product-backdrop'); if(!backdrop||backdrop.classList.contains('is-closing'))return; backdrop.classList.remove('is-visible'); backdrop.classList.add('is-closing'); selectedProduct=null; window.setTimeout(()=>{backdrop.remove();if(!document.querySelector('#admin-overlay'))document.body.classList.remove('no-scroll');},260); }
function showProductForm(p=null) { editingProduct=p?.id||null; document.body.insertAdjacentHTML('beforeend',renderProductForm(p)); document.querySelector('#product-form input[name="name"]')?.focus(); }
function showCollectionForm(c=null) { editingCollection=c?.id||null; document.body.insertAdjacentHTML('beforeend',renderCollectionForm(c)); document.querySelector('#collection-form input[name="name"]')?.focus(); }
function closeForm() { document.querySelector('#form-backdrop')?.remove(); editingProduct=null; editingCollection=null; }
function render() { document.querySelector('#app').innerHTML=renderHome(); }
function renderSmooth() {
  const update=()=>render();
  if(document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches) document.startViewTransition(update);
  else update();
}

async function initialize() {
  try {
    const { data: sessionData } = await supabase.auth.getSession();
    session = sessionData.session;
    await loadData(false);
    render();
    if (new URLSearchParams(window.location.search).get('recovery') === '1') {
      if (session) showSetNewPassword();
      else showMessage('Enlace no válido', 'El enlace de recuperación ha caducado o ya se ha utilizado. Solicita uno nuevo desde el acceso de administración.');
    }
    if (adminMode) await openAdmin();
  } catch (error) {
    console.error(error);
    document.querySelector('#app').innerHTML = '<main class="section-wrap"><h1>No se pudo cargar el catálogo</h1><p>Comprueba la conexión con Supabase y vuelve a intentarlo.</p></main>';
  }
}
initialize();
supabase.auth.onAuthStateChange((_event, nextSession) => { session = nextSession; });

document.addEventListener('click', async e=>{
 // El fondo del panel no es un botón ni un enlace: comprobarlo antes del filtro.
 if(e.target?.id==='admin-overlay'){closeAdmin();return;}
 const t=e.target.closest('button,a'); if(!t)return;
 
 if(t.id==='close-login'||t.id==='cancel-login'){document.querySelector('#login-backdrop')?.remove();return;}
 if(t.id==='forgot-password'){showRecoveryRequest();return;}
 if(t.id==='back-to-login'){document.querySelector('#login-backdrop')?.remove();showLogin();return;}
 if(t.id==='open-admin'){openAdmin();return;}
 if(t.id==='sign-out'){await supabase.auth.signOut();session=null;isAdmin=false;closeAdmin();const url=new URL(window.location.href);url.searchParams.delete('admin');window.history.replaceState(null,'',url.pathname+url.search+url.hash);adminMode=false;toast('Sesión cerrada.');return;}
 if(t.id==='mobile-menu'){const nav=document.querySelector('.main-nav');const open=nav.classList.toggle('mobile-open');t.setAttribute('aria-expanded',String(open));return;}
 if(t.dataset.collection){activeCollection=t.dataset.collection;activeAvailability='all';renderSmooth();document.querySelector('#catalogo')?.scrollIntoView({behavior:'smooth',block:'start'});return;}
 if(t.dataset.filterCollection!==undefined){activeCollection=t.dataset.filterCollection;renderSmooth();document.querySelector('#catalogo')?.scrollIntoView({behavior:'smooth',block:'start'});return;}
 if(t.dataset.product){showProduct(t.dataset.product);return;}
 if(t.id==='clear-filters'){activeCollection='all';activeAvailability='all';searchTerm='';sortBy='featured';renderSmooth();document.querySelector('#catalogo')?.scrollIntoView({behavior:'smooth',block:'start'});return;}
 if(t.id==='close-product'||t.id==='product-backdrop'){if(t.id==='product-backdrop'&&e.target!==t)return;closeProduct();return;}
 if(t.id==='close-admin'){closeAdmin();return;}
 if(t.id==='confirm-cancel'||t.id==='confirm-backdrop'){if(t.id==='confirm-backdrop'&&e.target!==t)return;document.querySelector('#confirm-backdrop')?.remove();return;}
 if(t.dataset.adminTab){adminTab=t.dataset.adminTab;refreshAdmin();return;}
 if(t.id==='add-product'){showProductForm();return;}
 if(t.id==='add-collection'){showCollectionForm();return;}
 if(t.dataset.editProduct){showProductForm(data.products.find(p=>p.id===t.dataset.editProduct));return;}
 if(t.dataset.deleteProduct){if(await showConfirm('¿Eliminar este pendiente?','Esta acción no se puede deshacer.','Eliminar pendiente')){const id=t.dataset.deleteProduct;const { error }=await supabase.from('products').delete().eq('id',id);if(error){toast('Error al eliminar: '+error.message);return;}data.products=data.products.filter(p=>p.id!==id);render();refreshAdmin();toast('Pendiente eliminado.');}return;}
 if(t.dataset.editCollection){showCollectionForm(data.collections.find(c=>c.id===t.dataset.editCollection));return;}
 if(t.dataset.deleteCollection){const id=t.dataset.deleteCollection;if(await showConfirm('¿Eliminar esta colección?','Los productos asociados se conservarán sin colección.','Eliminar colección')){const { error }=await supabase.from('collections').delete().eq('id',id);if(error){toast('Error al eliminar: '+error.message);return;}data.collections=data.collections.filter(c=>c.id!==id);data.products=data.products.map(p=>p.collectionId===id?{...p,collectionId:''}:p);render();refreshAdmin();toast('Colección eliminada.');}return;}
 if(t.id==='close-form'||t.id==='cancel-form'){closeForm();return;}
 if(t.dataset.galleryIndex!==undefined){const idx=Number(t.dataset.galleryIndex);const p=selectedProduct;document.querySelector('#modal-main-image').src=p.images[idx];document.querySelectorAll('.gallery-thumb').forEach((el,i)=>el.classList.toggle('selected',i===idx));return;}
 if(t.id==='privacy-link'){e.preventDefault();showMessage('Política de privacidad','Antes de publicar, añade aquí el aviso legal y la política de privacidad correspondientes a tu actividad.');return;}
});

document.addEventListener('input',e=>{if(e.target.id==='search-input'){searchTerm=e.target.value;const pos=e.target.selectionStart;const grid=document.querySelector('#product-grid');if(grid){const updateGrid=()=>{grid.innerHTML=visibleProducts().map(renderProductCard).join('')||'<div class="empty-catalog"><h3>No encontramos ese diseño.</h3><p>Prueba con otro nombre o limpia la búsqueda.</p></div>';};if(document.startViewTransition&&!matchMedia('(prefers-reduced-motion: reduce)').matches){grid.style.viewTransitionName='catalog-grid';document.startViewTransition(updateGrid);}else updateGrid();const count=document.querySelector('.results-count');if(count)count.textContent=`${visibleProducts().length} diseños encontrados`;const input=document.querySelector('#search-input');input.focus();input.setSelectionRange(pos,pos);}}});
document.addEventListener('change',e=>{if(e.target.id==='sort-select'){sortBy=e.target.value;renderSmooth();}if(e.target.id==='availability-select'){activeAvailability=e.target.value;renderSmooth();}if(e.target.name==='images'){const preview=document.querySelector('#upload-preview');if(preview){preview.innerHTML=[...e.target.files].map(f=>`<span>${esc(f.name)}</span>`).join('');}}});
document.addEventListener('submit',async e=>{

 if(e.target.id==='recovery-request-form'){e.preventDefault();const fd=new FormData(e.target);const errorBox=document.querySelector('#login-error');const submit=e.target.querySelector('button[type="submit"]');submit.disabled=true;submit.textContent='Enviando…';const {error}=await supabase.auth.resetPasswordForEmail(fd.get('email'),{redirectTo:'https://lunaria-studio.onrender.com/?recovery=1'});if(error){errorBox.textContent='No se pudo enviar el enlace. Comprueba el email e inténtalo de nuevo.';submit.disabled=false;submit.textContent='Enviar enlace';return;}e.target.innerHTML='<p class="eyebrow">LUNARIA STUDIO</p><h3>Revisa tu correo</h3><p>Si existe una cuenta con ese email, recibirás un enlace para establecer una contraseña nueva. Revisa también la carpeta de spam.</p><div class="form-actions"><button type="button" class="button-primary" id="close-login">Entendido</button></div>';return;}
 if(e.target.id==='set-new-password-form'){e.preventDefault();const fd=new FormData(e.target);const errorBox=document.querySelector('#password-reset-error');if(fd.get('password')!==fd.get('confirmPassword')){errorBox.textContent='Las contraseñas no coinciden.';return;}const submit=e.target.querySelector('button[type="submit"]');submit.disabled=true;submit.textContent='Guardando…';const {error}=await supabase.auth.updateUser({password:fd.get('password')});if(error){errorBox.textContent='No se pudo actualizar la contraseña. Solicita un enlace nuevo e inténtalo otra vez.';submit.disabled=false;submit.textContent='Guardar contraseña';return;}await supabase.auth.signOut();document.querySelector('#password-reset-backdrop')?.remove();const cleanUrl=new URL(window.location.href);cleanUrl.searchParams.delete('recovery');window.history.replaceState(null,'',cleanUrl.pathname+cleanUrl.search+cleanUrl.hash);showLogin();const msg=document.querySelector('#login-form .login-error');if(msg)msg.textContent='Contraseña actualizada. Ya puedes iniciar sesión.';return;}
 if(e.target.id==='login-form'){e.preventDefault();const fd=new FormData(e.target);const errorBox=document.querySelector('#login-error');const submit=e.target.querySelector('button[type="submit"]');submit.disabled=true;submit.textContent='Entrando…';const {data:authData,error}=await supabase.auth.signInWithPassword({email:fd.get('email'),password:fd.get('password')});if(error){errorBox.textContent='No se ha podido iniciar sesión. Comprueba el email y la contraseña.';submit.disabled=false;submit.textContent='Entrar';return;}session=authData.session;try{isAdmin=await verifyAdmin();if(!isAdmin){await supabase.auth.signOut();session=null;throw new Error('Esta cuenta no está autorizada como administradora.');}document.querySelector('#login-backdrop')?.remove();keepAdminUrl();await loadData(true);render();refreshAdmin();}catch(error){errorBox.textContent=error.message;submit.disabled=false;submit.textContent='Entrar';}}
 if(e.target.id==='product-form'){e.preventDefault();const f=e.target;const fd=new FormData(f);const files=[...f.querySelector('input[name="images"]').files];const existing=data.products.find(p=>p.id===editingProduct);const id=editingProduct||crypto.randomUUID();try{const images=await uploadProductImages(files,id,existing?.images||[]);const product={id,name:fd.get('name').trim(),price:Number(fd.get('price')),collectionId:fd.get('collectionId'),description:fd.get('description').trim(),materials:fd.get('materials').trim(),status:fd.get('status'),images,featured:fd.get('featured')==='on',published:fd.get('published')==='on',createdAt:existing?.createdAt||Date.now()};const { error }=await supabase.from('products').upsert({id:product.id,name:product.name,price:product.price,collection_id:product.collectionId||null,description:product.description,materials:product.materials,status:product.status,images:product.images,featured:product.featured,published:product.published,created_at:existing?new Date(existing.createdAt).toISOString():new Date().toISOString(),updated_at:new Date().toISOString()});if(error)throw error;if(editingProduct)data.products=data.products.map(p=>p.id===id?product:p);else data.products.unshift(product);closeForm();render();refreshAdmin();toast(editingProduct?'Pendiente actualizado.':'Pendiente añadido.');}catch(error){console.error(error);toast('No se pudo guardar: '+error.message);}return;}
 if(e.target.id==='collection-form'){e.preventDefault();const fd=new FormData(e.target);const c={id:editingCollection||crypto.randomUUID(),name:fd.get('name').trim(),description:fd.get('description').trim(),order:Number(fd.get('order'))||1,visible:fd.get('visible')==='on'};const {error}=await supabase.from('collections').upsert({id:c.id,name:c.name,description:c.description,display_order:c.order,is_visible:c.visible});if(error){toast('No se pudo guardar: '+error.message);return;}if(editingCollection)data.collections=data.collections.map(x=>x.id===editingCollection?c:x);else data.collections.push(c);closeForm();render();refreshAdmin();toast('Colección guardada.');return;}
 if(e.target.id==='settings-form'){e.preventDefault();const fd=new FormData(e.target);const settings={...data.settings,intro:fd.get('intro'),slogan:fd.get('slogan'),instagram:fd.get('instagram'),email:fd.get('email')};const {error}=await supabase.from('brand_settings').upsert({id:1,intro:settings.intro,slogan:settings.slogan,instagram_url:settings.instagram,contact_email:settings.email});if(error){toast('No se pudieron guardar los ajustes: '+error.message);return;}data.settings=settings;render();refreshAdmin();toast('Datos de marca actualizados.');return;}
});
document.addEventListener('keydown',e=>{if(e.key==='Escape'){if(document.querySelector('#form-backdrop'))closeForm();else if(document.querySelector('#product-backdrop'))closeProduct();else if(adminOpen)closeAdmin();}if(e.key==='Tab'&&adminOpen){const modal=document.querySelector('.admin-panel');if(!modal)return;const focusables=[...modal.querySelectorAll('button,a,input,select,textarea,[tabindex]:not([tabindex="-1"])')].filter(el=>!el.disabled);if(!focusables.length)return;const first=focusables[0],last=focusables[focusables.length-1];if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}}});

// Add live-region toast once so feedback is announced to assistive technology.
document.body.insertAdjacentHTML('beforeend','<div id="toast" class="toast" role="status" aria-live="polite"></div>');

