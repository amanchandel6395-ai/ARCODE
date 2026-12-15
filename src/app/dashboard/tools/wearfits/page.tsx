'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Shirt,
  Footprints,
  ShoppingBag,
  Ruler,
  Code2,
  Upload,
  Sparkles,
  RefreshCw,
  Download,
  Camera,
  Check,
  ExternalLink,
  Copy,
} from 'lucide-react';
import toast from 'react-hot-toast';
import ModelViewer from '@/components/ar/ModelViewer';
import ARCodePreview from '@/components/ar/ARCodePreview';

type TabId = 'clothes' | 'footwear' | 'bags' | 'embed';

export default function WearFitsStudioPage() {
  const [activeTab, setActiveTab] = useState<TabId>('clothes');
  const [products, setProducts] = useState<any[]>([]);
  const [loadingProducts, setLoadingProducts] = useState(true);

  // Clothes Try-On state
  const [personFile, setPersonFile] = useState<File | null>(null);
  const [personPreview, setPersonPreview] = useState<string | null>(null);
  const [garmentFile, setGarmentFile] = useState<File | null>(null);
  const [garmentUrl, setGarmentUrl] = useState<string>(
    'https://images.unsplash.com/photo-1576995853123-5a10305d93c0?w=600&auto=format&fit=crop'
  );
  const [garmentCategory, setGarmentCategory] = useState<'upper_body' | 'full_body'>('upper_body');
  const [tryOnResult, setTryOnResult] = useState<any>(null);
  const [runningTryOn, setRunningTryOn] = useState(false);

  // Foot Size Scanner state
  const [footFile, setFootFile] = useState<File | null>(null);
  const [footLengthMm, setFootLengthMm] = useState(262);
  const [footWidthMm, setFootWidthMm] = useState(98);
  const [sizeBrand, setSizeBrand] = useState('Nike');
  const [sizeResult, setSizeResult] = useState<any>(null);
  const [scanningFoot, setScanningFoot] = useState(false);

  // Add Product (2D-to-3D Digitizer) state
  const [newProdName, setNewProdName] = useState('');
  const [newProdBrand, setNewProdBrand] = useState('WearFits Studio');
  const [newProdCat, setNewProdCat] = useState<'footwear' | 'bag' | 'clothes'>('footwear');
  const [newProdFile, setNewProdFile] = useState<File | null>(null);
  const [creatingProduct, setCreatingProduct] = useState(false);

  // Selected product for Footwear / Bags / Embed
  const [selectedProduct, setSelectedProduct] = useState<any>(null);

  const personInputRef = useRef<HTMLInputElement>(null);
  const garmentInputRef = useRef<HTMLInputElement>(null);
  const footInputRef = useRef<HTMLInputElement>(null);
  const prodInputRef = useRef<HTMLInputElement>(null);

  const loadProducts = async () => {
    setLoadingProducts(true);
    try {
      const res = await fetch('/api/tryon/products');
      if (res.ok) {
        const json = await res.json();
        const list = json.data || [];
        setProducts(list);
        if (!selectedProduct && list.length > 0) setSelectedProduct(list[0]);
      }
    } finally {
      setLoadingProducts(false);
    }
  };

  useEffect(() => {
    loadProducts();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleRunClothesTryOn = async () => {
    if (!personFile) {
      toast.error('Please upload a person photo first!');
      return;
    }
    setRunningTryOn(true);
    setTryOnResult(null);
    try {
      const fd = new FormData();
      fd.append('person', personFile);
      if (garmentFile) fd.append('garment', garmentFile);
      else fd.append('garmentUrl', garmentUrl);
      fd.append('category', garmentCategory);

      const res = await fetch('/api/tryon/clothes', { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Try-On failed');
      setTryOnResult(data);
      toast.success('AI Clothes Try-On generated!');
    } catch (err: any) {
      toast.error(err.message || 'Could not generate try-on');
    } finally {
      setRunningTryOn(false);
    }
  };

  const handleRunSizeRecommendation = async () => {
    setScanningFoot(true);
    try {
      let res: Response;
      if (footFile) {
        const fd = new FormData();
        fd.append('file', footFile);
        fd.append('brand', sizeBrand);
        res = await fetch('/api/tryon/size-recommend', { method: 'POST', body: fd });
      } else {
        res = await fetch('/api/tryon/size-recommend', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            footLengthMm,
            footWidthMm,
            brand: sizeBrand,
            productId: selectedProduct?.id,
          }),
        });
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Scan failed');
      setSizeResult(data);
      setFootLengthMm(data.footLengthMm);
      setFootWidthMm(data.footWidthMm);
      toast.success(`Best Fit: ${data.recommendedSize} (${data.fitScore}% match)`);
    } catch (err: any) {
      toast.error(err.message || 'Size scan failed');
    } finally {
      setScanningFoot(false);
    }
  };

  const handleCreateProduct = async () => {
    if (!newProdName.trim() || !newProdFile) {
      toast.error('Enter product name and select a 2D product image');
      return;
    }
    setCreatingProduct(true);
    try {
      const fd = new FormData();
      fd.append('name', newProdName);
      fd.append('brand', newProdBrand);
      fd.append('category', newProdCat);
      fd.append('file', newProdFile);
      fd.append('auto3d', 'true');

      const res = await fetch('/api/tryon/products', { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to digitize product');
      setProducts((prev) => [data, ...prev]);
      setSelectedProduct(data);
      setNewProdName('');
      setNewProdFile(null);
      toast.success('Product digitized into 3D (.GLB + .USDZ)!');
    } catch (err: any) {
      toast.error(err.message || 'Failed');
    } finally {
      setCreatingProduct(false);
    }
  };

  const tunnelOrigin =
    typeof window !== 'undefined' && !window.location.hostname.includes('localhost')
      ? window.location.origin
      : process.env.NEXT_PUBLIC_APP_URL || 'https://ar-code-platform.vercel.app';

  const footwearList = products.filter((p) => p.category === 'footwear');
  const bagList = products.filter((p) => p.category === 'bag');
  const clothesList = products.filter((p) => p.category === 'clothes');

  const embedCode = selectedProduct
    ? `<iframe src="${tunnelOrigin}/tryon/${selectedProduct.id}" width="100%" height="620" style="border:none;border-radius:16px;" allow="camera; xr-spatial-tracking; gyroscope"></iframe>`
    : '';

  return (
    <div className="space-y-8 animate-fade-in max-w-6xl">
      {/* Hidden File Inputs */}
      <input
        ref={personInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) {
            setPersonFile(f);
            setPersonPreview(URL.createObjectURL(f));
          }
        }}
      />
      <input
        ref={garmentInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) {
            setGarmentFile(f);
            setGarmentUrl(URL.createObjectURL(f));
          }
        }}
      />
      <input
        ref={footInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) setFootFile(f);
        }}
      />
      <input
        ref={prodInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) setNewProdFile(f);
        }}
      />

      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-50 text-indigo-700 text-xs font-semibold mb-2">
            <Sparkles className="w-3.5 h-3.5" />
            WEARFITS Virtual Try-On &amp; Size AI Suite
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-dark-900">
            AR Footwear, Bags &amp; AI Clothes Try-On
          </h1>
          <p className="text-sm text-dark-500">
            AI apparel fitting, smartphone foot size measurement, 2D-to-3D product digitization &amp; e-commerce embed SDK.
          </p>
        </div>

        <Link href="/dashboard" className="btn-secondary text-xs px-4 py-2">
          ← Dashboard
        </Link>
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-dark-100 pb-3">
        {[
          { id: 'clothes', label: 'AI Clothes Try-On', icon: Shirt },
          { id: 'footwear', label: 'AR Footwear & Size AI', icon: Footprints },
          { id: 'bags', label: 'AR Bags & 2D-to-3D', icon: ShoppingBag },
          { id: 'embed', label: 'Shopify / API Embed', icon: Code2 },
        ].map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id as TabId)}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-all ${
              activeTab === tab.id
                ? 'bg-dark-900 text-white shadow-md'
                : 'bg-white text-dark-600 border border-dark-100 hover:bg-dark-50'
            }`}
          >
            <tab.icon className="w-4 h-4" />
            <span>{tab.label}</span>
          </button>
        ))}
      </div>

      {/* TAB 1: AI CLOTHES TRY-ON */}
      {activeTab === 'clothes' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-6 space-y-5">
            <div className="card p-6 space-y-5">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-dark-700 mb-2">
                  1. Upload Your Photo (Person / Model)
                </label>
                <div
                  onClick={() => personInputRef.current?.click()}
                  className="border-2 border-dashed border-dark-200 hover:border-indigo-400 rounded-2xl p-5 text-center cursor-pointer bg-dark-50/50"
                >
                  {personPreview ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={personPreview} alt="Person" className="h-40 mx-auto rounded-xl object-contain" />
                  ) : (
                    <>
                      <Upload className="w-7 h-7 text-indigo-600 mx-auto mb-2" />
                      <p className="text-xs font-semibold text-dark-800">Click to upload person photo</p>
                      <p className="text-[11px] text-dark-400 mt-1">Front-facing upper or full body photo</p>
                    </>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-dark-700 mb-2">
                  2. Select or Upload Garment
                </label>
                <div className="grid grid-cols-3 gap-2 mb-3">
                  {clothesList.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        setGarmentFile(null);
                        setGarmentUrl(c.imageUrl);
                      }}
                      className={`p-2 rounded-xl border text-left transition-all ${
                        garmentUrl === c.imageUrl ? 'border-indigo-500 bg-indigo-50/50' : 'border-dark-100'
                      }`}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={c.imageUrl} alt={c.name} className="w-full h-16 object-cover rounded-lg mb-1" />
                      <div className="text-[10px] font-bold text-dark-900 truncate">{c.name}</div>
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => garmentInputRef.current?.click()}
                    className="p-2 rounded-xl border-2 border-dashed border-dark-200 hover:border-indigo-400 flex flex-col items-center justify-center text-center"
                  >
                    <Upload className="w-5 h-5 text-indigo-600 mb-1" />
                    <span className="text-[10px] font-semibold text-dark-700">
                      {garmentFile ? garmentFile.name : 'Upload Garment'}
                    </span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                {[
                  { id: 'upper_body', label: 'Upper Body (Shirt/Jacket)' },
                  { id: 'full_body', label: 'Full Body (Dress/Coat)' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setGarmentCategory(opt.id as any)}
                    className={`py-2 px-3 rounded-xl text-xs font-semibold border ${
                      garmentCategory === opt.id
                        ? 'border-indigo-600 bg-indigo-50 text-indigo-800'
                        : 'border-dark-100 text-dark-600'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <button
                onClick={handleRunClothesTryOn}
                disabled={runningTryOn}
                className="btn-primary w-full py-3.5 text-sm justify-center gap-2 bg-gradient-to-r from-indigo-600 to-purple-600"
              >
                {runningTryOn ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    AI Fitting Garment...
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    Generate AI Clothes Try-On
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="card p-6 h-full flex flex-col justify-between">
              <div>
                <h3 className="font-bold text-sm text-dark-900 mb-1">AI Try-On Result</h3>
                <p className="text-[11px] text-dark-400 mb-4">
                  Face, hair &amp; background preserved — garment warped &amp; shaded onto body
                </p>
              </div>

              {tryOnResult ? (
                <div className="space-y-4">
                  <div className="rounded-2xl overflow-hidden bg-dark-950 flex items-center justify-center p-2">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={tryOnResult.resultImageUrl}
                      alt="Try-on Result"
                      className="max-h-[420px] rounded-xl object-contain"
                    />
                  </div>
                  <div className="flex items-center justify-between text-xs text-dark-500">
                    <span>Processed in {(tryOnResult.elapsedMs / 1000).toFixed(1)}s</span>
                    <a
                      href={tryOnResult.resultImageUrl}
                      download
                      className="btn-secondary py-2 px-4 text-xs gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download Result
                    </a>
                  </div>
                </div>
              ) : (
                <div className="h-80 rounded-2xl bg-dark-50 border border-dark-100 flex items-center justify-center p-6 text-center text-xs text-dark-400">
                  Upload a person photo &amp; choose a garment to preview the AI virtual try-on.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: AR FOOTWEAR & SIZE AI */}
      {activeTab === 'footwear' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-6 space-y-5">
            <div className="card p-6 space-y-4">
              <h3 className="font-bold text-sm text-dark-900 flex items-center gap-2">
                <Footprints className="w-4 h-4 text-indigo-600" />
                Select 3D Footwear Model
              </h3>
              <div className="grid grid-cols-2 gap-3">
                {footwearList.map((shoe) => (
                  <button
                    key={shoe.id}
                    type="button"
                    onClick={() => setSelectedProduct(shoe)}
                    className={`p-3 rounded-xl border text-left transition-all ${
                      selectedProduct?.id === shoe.id
                        ? 'border-indigo-500 bg-indigo-50/50'
                        : 'border-dark-100 hover:border-dark-200'
                    }`}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={shoe.imageUrl} alt={shoe.name} className="w-full h-20 object-cover rounded-lg mb-2" />
                    <div className="font-bold text-xs text-dark-900">{shoe.name}</div>
                    <div className="text-[10px] text-dark-400">{shoe.brand}</div>
                  </button>
                ))}
              </div>

              {selectedProduct?.glbUrl && (
                <div className="h-72 rounded-2xl overflow-hidden border border-dark-100">
                  <ModelViewer
                    src={selectedProduct.glbUrl}
                    iosSrc={selectedProduct.usdzUrl || undefined}
                    alt={selectedProduct.name}
                    className="w-full h-full"
                  />
                </div>
              )}

              {selectedProduct && (
                <Link
                  href={`/tryon/${selectedProduct.id}`}
                  target="_blank"
                  className="btn-primary w-full py-2.5 text-xs justify-center gap-1.5"
                >
                  <Camera className="w-3.5 h-3.5" />
                  Launch Live Phone Shoe Try-On
                </Link>
              )}
            </div>
          </div>

          {/* AI Foot Measurement & Brand Size Recommender */}
          <div className="lg:col-span-6 space-y-5">
            <div className="card p-6 space-y-4">
              <h3 className="font-bold text-sm text-dark-900 flex items-center gap-2">
                <Ruler className="w-4 h-4 text-emerald-600" />
                AI Foot Measurement &amp; Size Recommender
              </h3>

              <div
                onClick={() => footInputRef.current?.click()}
                className="border-2 border-dashed border-dark-200 hover:border-emerald-400 rounded-2xl p-5 text-center cursor-pointer bg-dark-50/50"
              >
                <Camera className="w-6 h-6 text-emerald-600 mx-auto mb-1.5" />
                <p className="text-xs font-semibold text-dark-800">
                  {footFile ? `Foot Photo: ${footFile.name}` : 'Upload Foot Photo for AI Scan (Optional)'}
                </p>
                <p className="text-[11px] text-dark-400 mt-0.5">
                  Or adjust exact mm measurements below
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-dark-700 mb-1">
                    Foot Length: {footLengthMm} mm
                  </label>
                  <input
                    type="range"
                    min="230"
                    max="295"
                    value={footLengthMm}
                    onChange={(e) => {
                      setFootFile(null);
                      setFootLengthMm(Number(e.target.value));
                    }}
                    className="w-full accent-emerald-600"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-dark-700 mb-1">
                    Foot Width: {footWidthMm} mm
                  </label>
                  <input
                    type="range"
                    min="85"
                    max="115"
                    value={footWidthMm}
                    onChange={(e) => {
                      setFootFile(null);
                      setFootWidthMm(Number(e.target.value));
                    }}
                    className="w-full accent-emerald-600"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-dark-700 mb-1">Brand Fit Profile</label>
                <div className="flex flex-wrap gap-2">
                  {['Nike', 'Adidas', 'Puma', 'Zara'].map((b) => (
                    <button
                      key={b}
                      type="button"
                      onClick={() => setSizeBrand(b)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                        sizeBrand === b
                          ? 'border-emerald-600 bg-emerald-50 text-emerald-800'
                          : 'border-dark-100 text-dark-600'
                      }`}
                    >
                      {b}
                    </button>
                  ))}
                </div>
              </div>

              <button
                onClick={handleRunSizeRecommendation}
                disabled={scanningFoot}
                className="btn-primary w-full py-3 text-xs justify-center gap-2 bg-gradient-to-r from-emerald-600 to-teal-600"
              >
                {scanningFoot ? 'Analyzing Foot Geometry...' : 'Calculate Best Size & Fit Heatmap'}
              </button>

              {sizeResult && (
                <div className="p-4 rounded-2xl bg-dark-950 text-white space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="text-[10px] uppercase tracking-wider text-emerald-400 font-bold">
                        Recommended {sizeResult.brand} Size
                      </div>
                      <div className="text-lg font-extrabold">{sizeResult.recommendedSize}</div>
                    </div>
                    <div className="text-right">
                      <div className="text-2xl font-black text-emerald-400">{sizeResult.fitScore}%</div>
                      <div className="text-[10px] text-dark-400">Fit Confidence</div>
                    </div>
                  </div>

                  {/* Visual Fit Heatmap */}
                  <div className="grid grid-cols-4 gap-2 pt-2 border-t border-dark-800">
                    {Object.entries(sizeResult.fitHeatmap || {}).map(([zone, status]) => (
                      <div key={zone} className="p-2 rounded-lg bg-dark-900 text-center">
                        <div className="text-[10px] text-dark-400 capitalize">{zone}</div>
                        <div
                          className={`text-xs font-bold mt-0.5 ${
                            status === 'Perfect'
                              ? 'text-emerald-400'
                              : status === 'Tight' || status === 'Snug'
                              ? 'text-amber-400'
                              : 'text-sky-400'
                          }`}
                        >
                          {String(status)}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: AR BAGS & 2D-TO-3D DIGITIZER */}
      {activeTab === 'bags' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-6 space-y-5">
            <div className="card p-6 space-y-4">
              <h3 className="font-bold text-sm text-dark-900">
                2D Product Photo → 3D AR Asset (.GLB + .USDZ)
              </h3>
              <input
                type="text"
                value={newProdName}
                onChange={(e) => setNewProdName(e.target.value)}
                placeholder="Product Name (e.g. Gucci Crossbody Bag)"
                className="input-field text-sm"
              />
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="text"
                  value={newProdBrand}
                  onChange={(e) => setNewProdBrand(e.target.value)}
                  placeholder="Brand"
                  className="input-field text-sm"
                />
                <select
                  value={newProdCat}
                  onChange={(e) => setNewProdCat(e.target.value as any)}
                  className="input-field text-sm bg-white"
                >
                  <option value="bag">Bag / Backpack</option>
                  <option value="footwear">Footwear / Sneaker</option>
                  <option value="clothes">Apparel / Clothes</option>
                </select>
              </div>
              <div
                onClick={() => prodInputRef.current?.click()}
                className="border-2 border-dashed border-dark-200 hover:border-primary-400 rounded-2xl p-6 text-center cursor-pointer bg-dark-50/50"
              >
                <Upload className="w-6 h-6 text-primary-600 mx-auto mb-1.5" />
                <div className="text-xs font-semibold text-dark-800">
                  {newProdFile ? `Selected: ${newProdFile.name}` : 'Upload 2D Studio Photo'}
                </div>
              </div>
              <button
                onClick={handleCreateProduct}
                disabled={creatingProduct}
                className="btn-primary w-full py-3 text-xs justify-center gap-2"
              >
                {creatingProduct ? 'Digitizing 2D Photo to 3D...' : 'Convert to 3D & Add to Catalog'}
              </button>
            </div>
          </div>

          <div className="lg:col-span-6 space-y-4">
            <div className="card p-6 space-y-4">
              <h3 className="font-bold text-sm text-dark-900">Bags &amp; Digitized Catalog</h3>
              <div className="grid grid-cols-2 gap-3 max-h-60 overflow-y-auto">
                {(bagList.length ? bagList : products).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setSelectedProduct(p)}
                    className={`p-3 rounded-xl border text-left ${
                      selectedProduct?.id === p.id ? 'border-primary-500 bg-primary-50/40' : 'border-dark-100'
                    }`}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={p.imageUrl} alt={p.name} className="w-full h-20 object-cover rounded-lg mb-2" />
                    <div className="font-bold text-xs text-dark-900 truncate">{p.name}</div>
                    <div className="text-[10px] text-dark-400 uppercase">{p.category}</div>
                  </button>
                ))}
              </div>
              {selectedProduct?.glbUrl && (
                <div className="h-64 rounded-2xl overflow-hidden border border-dark-100">
                  <ModelViewer
                    src={selectedProduct.glbUrl}
                    iosSrc={selectedProduct.usdzUrl || undefined}
                    alt={selectedProduct.name}
                    className="w-full h-full"
                  />
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: SHOPIFY / WOOCOMMERCE EMBED & QR */}
      {activeTab === 'embed' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-7 card p-6 space-y-5">
            <h3 className="font-bold text-sm text-dark-900">
              E-Commerce Widget &amp; REST API Integration
            </h3>
            <p className="text-xs text-dark-500">
              Embed this widget on any Shopify, WooCommerce, or custom product page to enable instant Try-On &amp; Size AI.
            </p>

            <div>
              <label className="block text-xs font-bold text-dark-700 mb-1.5">Select Product</label>
              <select
                value={selectedProduct?.id || ''}
                onChange={(e) => setSelectedProduct(products.find((p) => p.id === e.target.value))}
                className="input-field text-sm bg-white"
              >
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.category})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-bold text-dark-700">Embed Snippet (HTML / Shopify Liquid)</label>
                <button
                  onClick={() => {
                    navigator.clipboard.writeText(embedCode);
                    toast.success('Embed code copied!');
                  }}
                  className="text-xs text-primary-600 font-semibold flex items-center gap-1"
                >
                  <Copy className="w-3 h-3" /> Copy
                </button>
              </div>
              <pre className="p-4 rounded-xl bg-dark-950 text-emerald-400 font-mono text-[11px] overflow-x-auto">
                {embedCode}
              </pre>
            </div>

            <div>
              <label className="block text-xs font-bold text-dark-700 mb-1.5">WEARFITS REST API Endpoint</label>
              <pre className="p-4 rounded-xl bg-dark-900 text-dark-100 font-mono text-[11px] overflow-x-auto">
{`GET ${tunnelOrigin}/api/v1/tryon?category=footwear
Header: x-api-key: ak_live_79f32148bcf74291882ef94361c47a0b`}
              </pre>
            </div>
          </div>

          <div className="lg:col-span-5">
            {selectedProduct && (
              <div className="space-y-3">
                <ARCodePreview
                  url={`${tunnelOrigin}/tryon/${selectedProduct.id}`}
                  title={`Try On: ${selectedProduct.name}`}
                  brandColor="#4f46e5"
                  size={200}
                  showDownload={true}
                />
                <Link
                  href={`/tryon/${selectedProduct.id}`}
                  target="_blank"
                  className="btn-primary w-full py-2.5 text-xs justify-center gap-1.5"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Open Public Try-On Page
                </Link>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
