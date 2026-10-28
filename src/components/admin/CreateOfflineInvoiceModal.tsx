import React, { useState, useEffect, useRef } from "react";
import axios from "axios";
import {
  X,
  Plus,
  Trash2,
  FileText,
  CheckCircle,
  AlertCircle,
  Building,
  User,
  DollarSign,
  Sparkles,
  Search
} from "lucide-react";
import { KOTTRAVAI_COMPANY_DETAILS } from "@/config/companyDetails";

interface Product {
  id: string;
  name: string;
  price: number;
  originalPrice?: number;
  gst_rate?: number;
  category?: string;
  categorySlug?: string;
  sku?: string;
  image?: string;
  variants?: Array<{ weight: string; price: number }>;
}

const ENGRAVING_CHARGE_PER_PIECE = 25;

const hasEngravingCustomization = (customizationData?: InvoiceLineItem["customizationData"]) =>
  Boolean(
    customizationData?.engraving ||
      customizationData?.tag?.trim().toLowerCase() === "engraving"
  );

const buildCustomizationData = (item: InvoiceLineItem) => {
  const existingData = item.customizationData;
  const existingCharge = existingData?.isCustomized
    ? Number(existingData.customizationCharge || 0)
    : 0;
  const previousEngravingCharge = hasEngravingCustomization(existingData)
    ? ENGRAVING_CHARGE_PER_PIECE * item.quantity
    : 0;
  const otherCustomizationCharge = Math.max(
    0,
    existingCharge - previousEngravingCharge
  );

  if (!item.engraving) {
    if (!hasEngravingCustomization(existingData)) return existingData || null;

    const hasOtherCustomization =
      otherCustomizationCharge > 0 ||
      Boolean(
        existingData?.customText ||
          existingData?.customImage ||
          existingData?.specialInstructions
      );
    if (!hasOtherCustomization) return null;

    return {
      ...existingData,
      isCustomized: true,
      engraving: false,
      tag:
        existingData?.tag?.trim().toLowerCase() === "engraving"
          ? undefined
          : existingData?.tag,
      customizationCharge: otherCustomizationCharge,
    };
  }

  return {
    ...(existingData || {}),
    isCustomized: true,
    engraving: true,
    tag: "Engraving",
    customizationCharge:
      otherCustomizationCharge + ENGRAVING_CHARGE_PER_PIECE * item.quantity,
  };
};

interface InvoiceLineItem {
  id: string;
  name: string;
  price: number;
  basePrice: number;
  discountPercentage: number;
  quantity: number;
  selectedVariant: { weight: string; price: number } | null;
  gst_rate: number;
  isCustomItem?: boolean;
  customizationData?: {
    isCustomized?: boolean;
    customizationCharge?: number;
    engraving?: boolean;
    tag?: string;
    customText?: string;
    customImage?: string;
    specialInstructions?: string;
  } | null;
  engraving?: boolean;
}

const getProductOfferPercentage = (product?: Product) => {
  if (!product) return 0;
  const currentPrice = Number(product.price);
  const originalPrice = Number(product.originalPrice);
  if (currentPrice <= 0 || originalPrice <= currentPrice) return 0;
  return Math.round(((originalPrice - currentPrice) / originalPrice) * 10000) / 100;
};

interface CreateOfflineInvoiceModalProps {
  isOpen: boolean;
  onClose: () => void;
  products: Product[];
  apiBase: string;
  adminToken: string;
  onInvoiceCreated: (order: any) => void;
  onGenerateInvoicePdf?: (order: any) => void;
  editingOrder?: any | null;
}

const INDIAN_STATES = [
  "Tamil Nadu",
  "Andhra Pradesh",
  "Arunachal Pradesh",
  "Assam",
  "Bihar",
  "Chhattisgarh",
  "Goa",
  "Gujarat",
  "Haryana",
  "Himachal Pradesh",
  "Jharkhand",
  "Karnataka",
  "Kerala",
  "Madhya Pradesh",
  "Maharashtra",
  "Manipur",
  "Meghalaya",
  "Mizoram",
  "Nagaland",
  "Odisha",
  "Punjab",
  "Rajasthan",
  "Sikkim",
  "Telangana",
  "Tripura",
  "Uttar Pradesh",
  "Uttarakhand",
  "West Bengal",
  "Andaman and Nicobar Islands",
  "Chandigarh",
  "Dadra and Nagar Haveli and Daman and Diu",
  "Delhi",
  "Jammu and Kashmir",
  "Ladakh",
  "Lakshadweep",
  "Puducherry"
];

export const CreateOfflineInvoiceModal: React.FC<CreateOfflineInvoiceModalProps> = ({
  isOpen,
  onClose,
  products,
  apiBase,
  adminToken,
  onInvoiceCreated,
  onGenerateInvoicePdf,
  editingOrder = null
}) => {
  // Form State
  const [idempotencyKey, setIdempotencyKey] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [customerCompany, setCustomerCompany] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [customerPan, setCustomerPan] = useState("");
  const [address, setAddress] = useState("");
  const [city, setCity] = useState("");
  const [placeOfSupply, setPlaceOfSupply] = useState("Tamil Nadu");
  const [pincode, setPincode] = useState("");
  const [customerGstin, setCustomerGstin] = useState("");

  const [selectedProductId, setSelectedProductId] = useState("");
  const [selectedDiscountPercentage, setSelectedDiscountPercentage] = useState(0);
  const [selectedQty, setSelectedQty] = useState(1);
  const [selectedVariant, setSelectedVariant] = useState<any>(null);
  const [productSearch, setProductSearch] = useState("");
  const [productCategory, setProductCategory] = useState("");
  const [showCustomItemForm, setShowCustomItemForm] = useState(false);
  const [customItemName, setCustomItemName] = useState("");
  const [customItemPrice, setCustomItemPrice] = useState("");
  const [customItemGstRate, setCustomItemGstRate] = useState("0");
  const [customItemQuantity, setCustomItemQuantity] = useState(1);

  const [lineItems, setLineItems] = useState<InvoiceLineItem[]>([]);

  const [discountAmount, setDiscountAmount] = useState<number>(0);
  const [shippingFee, setShippingFee] = useState<number>(0);
  const [shippingTaxRate, _setShippingTaxRate] = useState<number>(0);
  const [invoiceGstRate, setInvoiceGstRate] = useState<number | "">("");

  const [paymentStatus, setPaymentStatus] = useState<"paid" | "pending" | "partial">("paid");
  const [paymentMethod, setPaymentMethod] = useState("Cash");
  const [paymentReference, setPaymentReference] = useState("");
  const [amountPaid, setAmountPaid] = useState<number>(0);
  const [invoiceDate, setInvoiceDate] = useState(
    new Date().toISOString().split("T")[0]
  );
  const [notes, setNotes] = useState("");

  // Preview & Async state
  const [preview, setPreview] = useState<any>(null);
  const [isPreviewLoading, setIsPreviewLoading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [createdOrder, setCreatedOrder] = useState<any>(null);
  const [errorMessage, setErrorMessage] = useState("");
  const submitErrorRef = useRef<HTMLDivElement>(null);

  const getProductCategory = (product: Product) =>
    product.category?.trim() ||
    product.categorySlug?.replace(/-/g, " ") ||
    "Uncategorized";
  const categories = Array.from(
    new Set(products.map(getProductCategory))
  ).sort((a, b) => a.localeCompare(b));
  const searchTerm = productSearch.trim().toLocaleLowerCase();
  const filteredProducts = products.filter((product) => {
    const category = getProductCategory(product);
    const matchesCategory = !productCategory || category === productCategory;
    const matchesSearch =
      !searchTerm ||
      [product.name, product.sku, category]
        .some((value) => value?.toLocaleLowerCase().includes(searchTerm));
    return matchesCategory && matchesSearch;
  });
  const groupedProducts = filteredProducts.reduce<Record<string, Product[]>>(
    (groups, product) => {
      const category = getProductCategory(product);
      (groups[category] ||= []).push(product);
      return groups;
    },
    {}
  );

  // Initialize Idempotency Key on open
  useEffect(() => {
    const key = `off-inv-${Date.now()}-${Math.random()
      .toString(36)
      .substring(2, 9)}`;
    setIdempotencyKey(key);
    setCreatedOrder(null);
    setErrorMessage("");
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || !editingOrder) return;

    let rawItems = editingOrder.items;
    if (typeof rawItems === "string") {
      try {
        rawItems = JSON.parse(rawItems);
      } catch (error) {
        console.error("Could not load invoice items for editing:", error);
        setErrorMessage("Could not load the saved invoice items.");
        return;
      }
    }
    if (!Array.isArray(rawItems)) {
      setErrorMessage("The saved invoice does not contain editable items.");
      return;
    }

    let addressDetails = editingOrder.billing_address ?? editingOrder.billingAddress;
    if (typeof addressDetails === "string" && addressDetails.trim().startsWith("{")) {
      try {
        addressDetails = JSON.parse(addressDetails);
      } catch {
        // Legacy invoices store the formatted address as plain text.
      }
    }
    const addressObject =
      addressDetails && typeof addressDetails === "object" ? addressDetails : null;
    const loadedItems = rawItems.map((item: any, index: number) => {
      const id = item.id || item.productId;
      const product = products.find((candidate) => candidate.id === id);
      const basePrice = Number(
        item.originalUnitPrice ??
          item.original_unit_price ??
          item.price ??
          item.unitPrice ??
          product?.originalPrice ??
          product?.price ??
          0
      );
      return {
        id: item.isCustomItem ? `custom-${index}` : id,
        name: item.name || item.productName || product?.name || "Invoice item",
        price: Number(item.unitPrice ?? item.price ?? basePrice),
        basePrice,
        discountPercentage: Number(item.discountPercentage || 0),
        quantity: Number(item.quantity || 1),
        selectedVariant: item.selectedVariant || null,
        gst_rate: Number(item.gstRate ?? item.gst_rate ?? product?.gst_rate ?? 0),
        isCustomItem: Boolean(item.isCustomItem),
        customizationData: item.customizationData || null,
        engraving: hasEngravingCustomization(item.customizationData),
      };
    });

    setCustomerName(editingOrder.customer_name || editingOrder.customerName || "");
    setCustomerCompany(editingOrder.customer_company || editingOrder.customerCompany || "");
    setCustomerEmail(editingOrder.customer_email || editingOrder.customerEmail || "");
    setCustomerPhone(editingOrder.customer_phone || editingOrder.customerPhone || "");
    setCustomerPan(editingOrder.customer_pan || editingOrder.customerPan || "");
    setCustomerGstin(editingOrder.customer_gstin || editingOrder.customerGstin || "");
    setAddress(
      addressObject?.address ||
        editingOrder.address ||
        (typeof addressDetails === "string" ? addressDetails : "") ||
        ""
    );
    setCity(addressObject?.city || editingOrder.city || "");
    setPincode(addressObject?.pincode || editingOrder.pincode || "");
    setPlaceOfSupply(
      editingOrder.place_of_supply ||
        editingOrder.placeOfSupply ||
        editingOrder.state ||
        "Tamil Nadu"
    );
    setLineItems(loadedItems);
    setDiscountAmount(Number(editingOrder.discount_server || 0));
    setShippingFee(Number(editingOrder.shipping_server || 0));
    setInvoiceGstRate("");
    const savedPaymentStatus = String(
      editingOrder.payment_status || editingOrder.paymentStatus || "paid"
    ).toLowerCase();
    setPaymentStatus(
      savedPaymentStatus === "partial" ? "partial" : savedPaymentStatus === "pending" ? "pending" : "paid"
    );
    setPaymentMethod(editingOrder.payment_method || editingOrder.paymentMethod || "Cash");
    setPaymentReference(editingOrder.payment_reference || editingOrder.paymentReference || "");
    setNotes(editingOrder.notes || "");
    setAmountPaid(Number(editingOrder.amount_paid ?? editingOrder.amountPaid ?? 0));
    setInvoiceDate(
      new Date(
        editingOrder.invoice_date ||
          editingOrder.invoiceDate ||
          editingOrder.date ||
          Date.now()
      )
        .toISOString()
        .slice(0, 10)
    );
  }, [isOpen, editingOrder, products]);

  // Sync amountPaid with grandTotal if paymentStatus is 'paid'
  useEffect(() => {
    if (paymentStatus === "paid" && preview?.grandTotal) {
      setAmountPaid(preview.grandTotal);
    }
  }, [paymentStatus, preview?.grandTotal]);

  useEffect(() => {
    if (!isOpen || editingOrder) return;
    setCustomerName("");
    setCustomerCompany("");
    setCustomerEmail("");
    setCustomerPhone("");
    setCustomerPan("");
    setAddress("");
    setCity("");
    setPlaceOfSupply("Tamil Nadu");
    setPincode("");
    setCustomerGstin("");
    setLineItems([]);
    setDiscountAmount(0);
    setShippingFee(0);
    setInvoiceGstRate("");
    setPaymentStatus("paid");
    setPaymentMethod("Cash");
    setPaymentReference("");
    setAmountPaid(0);
    setInvoiceDate(new Date().toISOString().slice(0, 10));
    setNotes("");
  }, [isOpen, editingOrder]);

  // Handle live preview calculation
  useEffect(() => {
    if (lineItems.length === 0) {
      setPreview(null);
      return;
    }

    const fetchPreview = async () => {
      setIsPreviewLoading(true);
      setErrorMessage("");
      try {
        const payload = {
          placeOfSupply,
          items: lineItems.map((item) => ({
            id: item.id,
            name: item.name.trim(),
            isCustomItem: item.isCustomItem || false,
            ...(item.isCustomItem
              ? { unitPrice: item.price, gstRate: item.gst_rate }
              : {}),
            quantity: item.quantity,
            selectedVariant: item.selectedVariant || null,
            discountPercentage: item.discountPercentage,
            customizationData: buildCustomizationData(item)
          })),
          discountAmount: Number(discountAmount || 0),
          shippingFee: Number(shippingFee || 0),
          shippingTaxRate: Number(shippingTaxRate || 0),
          gstRate: invoiceGstRate === "" ? null : invoiceGstRate
        };

        const res = await axios.post(
          `${apiBase}/api/admin/invoices/offline/preview`,
          payload,
          {
            headers: {
              "x-admin-secret": adminToken,
              "Content-Type": "application/json"
            }
          }
        );
        setPreview(res.data);
      } catch (err: any) {
        console.error("Preview Calc Error:", err);
        setErrorMessage(
          err.response?.data?.error || "Failed to calculate live price preview"
        );
      } finally {
        setIsPreviewLoading(false);
      }
    };

    const timer = setTimeout(fetchPreview, 300);
    return () => clearTimeout(timer);
  }, [
    lineItems,
    placeOfSupply,
    discountAmount,
    shippingFee,
    shippingTaxRate,
    invoiceGstRate,
    apiBase,
    adminToken
  ]);

  // Add Item to Line Items List
  const handleAddItem = () => {
    if (!selectedProductId) return;
    const prod = products.find((p) => p.id === selectedProductId);
    if (!prod) return;

    const currentPrice = Number(prod.price);
    const originalPrice = Number(prod.originalPrice);
    const hasProductDiscount = currentPrice > 0 && originalPrice > currentPrice;
    const discountPercentage = selectedDiscountPercentage;
    const selectedPrice = Number(selectedVariant?.price ?? prod.price);
    const basePrice = selectedVariant
      ? hasProductDiscount
        ? selectedPrice * (originalPrice / currentPrice)
        : selectedPrice
      : hasProductDiscount
        ? originalPrice
        : currentPrice;
    const itemPrice =
      Math.round(basePrice * (1 - discountPercentage / 100) * 100) / 100;

    const newItem = {
      id: prod.id,
      name: prod.name,
      price: itemPrice,
      basePrice,
      discountPercentage,
      quantity: Number(selectedQty) || 1,
      selectedVariant,
      gst_rate: prod.gst_rate || 0
    };

    setLineItems((prev) => {
      const existingIdx = prev.findIndex(
        (i) =>
          i.id === newItem.id &&
          i.selectedVariant?.weight === newItem.selectedVariant?.weight
      );
      if (existingIdx >= 0) {
        const updated = [...prev];
        updated[existingIdx].quantity += newItem.quantity;
        return updated;
      }
      return [...prev, newItem];
    });

    setSelectedProductId("");
    setSelectedDiscountPercentage(0);
    setSelectedQty(1);
    setSelectedVariant(null);
  };

  const handleAddCustomItem = () => {
    const name = customItemName.trim();
    const price = Number(customItemPrice);
    const gstRate = Number(customItemGstRate);
    const quantity = Number(customItemQuantity);

    if (!name) {
      setErrorMessage("Enter a name for the invoice-only item");
      return;
    }
    if (!Number.isFinite(price) || price < 0) {
      setErrorMessage("Enter a valid price for the invoice-only item");
      return;
    }
    if (!Number.isFinite(gstRate) || gstRate < 0 || gstRate > 100) {
      setErrorMessage("GST rate must be between 0 and 100");
      return;
    }
    if (!Number.isInteger(quantity) || quantity < 1) {
      setErrorMessage("Quantity must be a whole number greater than zero");
      return;
    }

    setLineItems((prev) => [
      ...prev,
      {
        id: `custom-${Date.now()}-${prev.length}`,
        name,
        price: Math.round(price * 100) / 100,
        basePrice: Math.round(price * 100) / 100,
        discountPercentage: 0,
        quantity,
        selectedVariant: null,
        gst_rate: gstRate,
        isCustomItem: true,
      },
    ]);
    setCustomItemName("");
    setCustomItemPrice("");
    setCustomItemGstRate("0");
    setCustomItemQuantity(1);
    setShowCustomItemForm(false);
    setErrorMessage("");
  };

  // Remove Item
  const handleRemoveItem = (index: number) => {
    setLineItems((prev) => prev.filter((_, idx) => idx !== index));
  };

  // Update Item Quantity
  const handleUpdateQty = (index: number, newQty: number) => {
    if (newQty <= 0) return;
    setLineItems((prev) => {
      const updated = [...prev];
      updated[index].quantity = newQty;
      return updated;
    });
  };

  const handleUpdateDiscountPercentage = (index: number, percentage: number) => {
    if (!Number.isFinite(percentage)) return;
    const discountPercentage = Math.min(100, Math.max(0, percentage));
    setLineItems((prev) => {
      const updated = [...prev];
      const item = updated[index];
      updated[index] = {
        ...item,
        discountPercentage,
        price: Math.round(item.basePrice * (1 - discountPercentage / 100) * 100) / 100
      };
      return updated;
    });
  };

  // Update Item Unit Price directly
  const handleUpdatePrice = (index: number, newPrice: number) => {
    if (!Number.isFinite(newPrice) || newPrice < 0) return;
    setLineItems((prev) => {
      const updated = [...prev];
      const item = updated[index];
      const discountPercentage =
        item.basePrice > 0
          ? Math.min(100, Math.max(0, Math.round((1 - newPrice / item.basePrice) * 10000) / 100))
          : 0;
      updated[index] = {
        ...item,
        price: Math.round(newPrice * 100) / 100,
        discountPercentage
      };
      return updated;
    });
  };

  // Update Subtotal directly — back-calculates unit price from subtotal / qty
  const handleUpdateSubtotal = (index: number, newSubtotal: number) => {
    if (!Number.isFinite(newSubtotal) || newSubtotal < 0) return;
    setLineItems((prev) => {
      const updated = [...prev];
      const item = updated[index];
      const qty = item.quantity || 1;
      const built = buildCustomizationData(item);
      const extra = built?.isCustomized ? Number(built.customizationCharge || 0) : 0;
      const newPrice = Math.round((Math.max(0, newSubtotal - extra) / qty) * 100) / 100;
      const discountPercentage =
        item.basePrice > 0
          ? Math.min(100, Math.max(0, Math.round((1 - newPrice / item.basePrice) * 10000) / 100))
          : 0;
      updated[index] = {
        ...item,
        price: newPrice,
        discountPercentage
      };
      return updated;
    });
  };

  // Toggle Engraving (+₹25 per piece)
  const handleToggleEngraving = (index: number) => {
    setLineItems((prev) => {
      const updated = [...prev];
      updated[index] = { ...updated[index], engraving: !updated[index].engraving };
      return updated;
    });
  };

  // Update Item Name directly
  const handleUpdateName = (index: number, newName: string) => {
    setLineItems((prev) => {
      const updated = [...prev];
      updated[index] = { ...updated[index], name: newName };
      return updated;
    });
  };

  // Submit Invoice
  const handleSubmitInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerName.trim()) {
      alert("Customer Name is required");
      return;
    }
    if (lineItems.length === 0) {
      alert("Please add at least one product to the invoice");
      return;
    }

    setIsSubmitting(true);
    setErrorMessage("");

    try {
      const payload = {
        idempotencyKey,
        customer: {
          name: customerName.trim(),
          company: customerCompany.trim() || undefined,
          email: customerEmail.trim() || undefined,
          phone: customerPhone.trim() || undefined,
          pan: customerPan.trim().toUpperCase() || undefined,
          address: address.trim() || undefined,
          city: city.trim() || undefined,
          state: placeOfSupply,
          pincode: pincode.trim() || undefined,
          gstin: customerGstin.trim() || undefined
        },
        placeOfSupply,
        items: lineItems.map((item) => ({
          id: item.id,
          name: item.name.trim(),
          isCustomItem: item.isCustomItem || false,
          ...(item.isCustomItem
            ? { unitPrice: item.price, gstRate: item.gst_rate }
            : {}),
          quantity: item.quantity,
          selectedVariant: item.selectedVariant || null,
          discountPercentage: item.discountPercentage,
          customizationData: buildCustomizationData(item)
        })),
        discountAmount: Number(discountAmount || 0),
        shippingFee: Number(shippingFee || 0),
        shippingTaxRate: Number(shippingTaxRate || 0),
        gstRate: invoiceGstRate === "" ? null : invoiceGstRate,
        paymentStatus,
        paymentMethod,
        paymentReference: paymentReference.trim() || null,
        amountPaid: Number(amountPaid || 0),
        notes: notes.trim() || null,
        invoiceDate
      };

      const requestConfig = {
        headers: {
          "x-admin-secret": adminToken,
          "Content-Type": "application/json"
        }
      };
      const res = editingOrder
        ? await axios.put(
            `${apiBase}/api/admin/invoices/offline/${editingOrder.id}`,
            payload,
            requestConfig
          )
        : await axios.post(
            `${apiBase}/api/admin/invoices/offline`,
            payload,
            requestConfig
          );

      if (res.data && res.data.order) {
        const newOrder = res.data.order;
        setCreatedOrder(newOrder);
        onInvoiceCreated(newOrder);
      }
    } catch (err: any) {
      console.error("Create Offline Invoice Failure:", err);
      const responseErrors = err.response?.data?.errors;
      setErrorMessage(
        (Array.isArray(responseErrors) ? responseErrors.join(". ") : "") ||
          err.response?.data?.error ||
          err.response?.data?.message ||
          err.message ||
          "Failed to create offline invoice"
      );
      requestAnimationFrame(() =>
        submitErrorRef.current?.scrollIntoView({
          behavior: "smooth",
          block: "center",
        })
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl shadow-2xl max-w-4xl w-full max-h-[90vh] overflow-y-auto border border-purple-100 flex flex-col">
        {/* Modal Header */}
        <div className="bg-[#2D1B4E] text-white p-6 rounded-t-2xl flex items-center justify-between sticky top-0 z-10">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-[#8E2A8B] rounded-xl text-white">
              <FileText size={22} />
            </div>
            <div>
              <h3 className="text-xl font-black tracking-wide">
                {editingOrder ? "Edit Offline Invoice" : "Create Offline Invoice"}
              </h3>
              <p className="text-xs text-purple-200">
                Server-backed pricing foundation with GST & Idempotency
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 hover:bg-white/10 rounded-full transition-colors text-purple-200 hover:text-white"
          >
            <X size={20} />
          </button>
        </div>

        {/* Modal Content */}
        <div className="p-6 space-y-6 flex-1">
          {createdOrder ? (
            /* Confirmation Success Screen */
            <div className="text-center py-8 space-y-6 animate-in fade-in duration-300">
              <div className="w-16 h-16 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto">
                <CheckCircle size={36} />
              </div>
              <div>
                <h4 className="text-2xl font-black text-[#2D1B4E]">
                  {editingOrder
                    ? "Invoice Updated Successfully!"
                    : "Invoice Created Successfully!"}
                </h4>
                <p className="text-sm font-bold text-[#8E2A8B] mt-1">
                  Invoice Number: {createdOrder.invoice_number}
                </p>
                <p className="text-xs text-gray-500 mt-2">
                  Customer: {createdOrder.customer_name} | Total: ₹
                  {createdOrder.total}
                </p>
              </div>

              <div className="bg-purple-50 p-4 rounded-xl max-w-md mx-auto text-left text-xs space-y-1.5 border border-purple-100">
                <div className="flex justify-between">
                  <span className="text-gray-500 font-bold">Source:</span>
                  <span className="font-bold text-[#2D1B4E] uppercase">
                    {createdOrder.source}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500 font-bold">
                    Place of Supply:
                  </span>
                  <span className="font-bold text-gray-800">
                    {createdOrder.place_of_supply}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500 font-bold">
                    Payment Status:
                  </span>
                  <span className="font-bold text-emerald-600 uppercase">
                    {createdOrder.payment_status}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500 font-bold">
                    Idempotency Key:
                  </span>
                  <span className="font-mono text-[10px] text-gray-600">
                    {createdOrder.idempotency_key}
                  </span>
                </div>
                <div className="border-t border-purple-200 pt-2 mt-2">
                  <span className="text-gray-500 font-bold block mb-0.5">Bank Payment Details:</span>
                  <span className="font-mono text-[10px] text-[#2D1B4E] block font-bold">
                    {KOTTRAVAI_COMPANY_DETAILS.bankDetails.bankName} | A/C: {KOTTRAVAI_COMPANY_DETAILS.bankDetails.accountNumber} | IFSC: {KOTTRAVAI_COMPANY_DETAILS.bankDetails.ifscCode}
                  </span>
                </div>
              </div>

              <div className="flex justify-center gap-4 pt-4">
                {onGenerateInvoicePdf && (
                  <button
                    onClick={() => {
                      onGenerateInvoicePdf({
                        id: createdOrder.id,
                        orderId: createdOrder.order_id,
                        invoice_number: createdOrder.invoice_number,
                        date:
                          createdOrder.invoice_date || createdOrder.created_at,
                        customerName: createdOrder.customer_name,
                        customerEmail: createdOrder.customer_email,
                        customerPhone: createdOrder.customer_phone,
                        address: createdOrder.address,
                        city: createdOrder.city,
                        state: createdOrder.state,
                        pincode: createdOrder.pincode,
                        total: createdOrder.total,
                        invoice_date: createdOrder.invoice_date,
                        payment_method: createdOrder.payment_method,
                        payment_status: createdOrder.payment_status,
                        source: createdOrder.source || "offline",
                        place_of_supply: createdOrder.place_of_supply,
                        customer_gstin: createdOrder.customer_gstin,
                        customer_pan: createdOrder.customer_pan,
                        customer_company: createdOrder.customer_company,
                        billing_address: createdOrder.billing_address,
                        items:
                          typeof createdOrder.items === "string"
                            ? JSON.parse(createdOrder.items)
                            : createdOrder.items,
                        subtotal_server: createdOrder.subtotal_server,
                        taxable_amount_server: createdOrder.taxable_amount_server,
                        shipping_server: createdOrder.shipping_server,
                        total_server: createdOrder.total_server,
                        total_gst_server: createdOrder.total_gst_server,
                        discount_server: createdOrder.discount_server,
                        cgst_server: createdOrder.cgst_server,
                        sgst_server: createdOrder.sgst_server,
                        igst_server: createdOrder.igst_server
                      });
                    }}
                    className="bg-[#8E2A8B] text-white px-6 py-2.5 rounded-xl font-bold hover:bg-[#2D1B4E] transition-all flex items-center gap-2 shadow-md"
                  >
                    <FileText size={18} />
                    Download / Print Invoice
                  </button>
                )}
                <button
                  onClick={onClose}
                  className="bg-gray-100 text-gray-700 px-6 py-2.5 rounded-xl font-bold hover:bg-gray-200 transition-colors"
                >
                  Close
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmitInvoice} className="space-y-6">
              {errorMessage && (
                <div className="p-4 bg-red-50 border border-red-200 rounded-xl text-red-700 text-xs font-bold flex items-center gap-3">
                  <AlertCircle size={18} className="shrink-0" />
                  <span>{errorMessage}</span>
                </div>
              )}

              {/* SECTION 1: Customer Details */}
              <div className="bg-gray-50/70 p-5 rounded-2xl border border-gray-100 space-y-4">
                <h4 className="text-sm font-black text-[#2D1B4E] uppercase tracking-wider flex items-center gap-2">
                  <User size={16} className="text-[#8E2A8B]" />
                  1. Customer Information
                </h4>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div>
                    <label className="text-xs font-bold text-gray-700 block mb-1">
                      Customer Name *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="Full Name"
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      className="w-full border border-gray-300 rounded-lg px-3 py-2 text-xs focus:ring-2 focus:ring-[#8E2A8B]/20 focus:border-[#8E2A8B] outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-gray-700 block mb-1">
                      Company Name
                    </label>
                    <input
                      type="text"
                      placeholder="Company (Optional)"
                      value={customerCompany}
                      onChange={(e) => setCustomerCompany(e.target.value)}
                      className="w-full border border-gray-300 rounded-lg px-3 py-2 text-xs focus:ring-2 focus:ring-[#8E2A8B]/20 focus:border-[#8E2A8B] outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-gray-700 block mb-1">
                      Customer GSTIN
                    </label>
                    <input
                      type="text"
                      placeholder="33AAAAA0000A1Z5"
                      maxLength={15}
                      value={customerGstin}
                      onChange={(e) => setCustomerGstin(e.target.value)}
                      className="w-full border border-gray-300 rounded-lg px-3 py-2 text-xs focus:ring-2 focus:ring-[#8E2A8B]/20 focus:border-[#8E2A8B] outline-none font-mono uppercase"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-gray-700 block mb-1">
                      Customer PAN (Optional)
                    </label>
                    <input
                      type="text"
                      placeholder="ABCDE1234F"
                      maxLength={10}
                      value={customerPan}
                      onChange={(e) => setCustomerPan(e.target.value.toUpperCase())}
                      className="w-full border border-gray-300 rounded-lg px-3 py-2 text-xs focus:ring-2 focus:ring-[#8E2A8B]/20 focus:border-[#8E2A8B] outline-none font-mono uppercase"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-gray-700 block mb-1">
                      Email Address (Optional)
                    </label>
                    <input
                      type="email"
                      placeholder="email@example.com"
                      value={customerEmail}
                      onChange={(e) => setCustomerEmail(e.target.value)}
                      className="w-full border border-gray-300 rounded-lg px-3 py-2 text-xs focus:ring-2 focus:ring-[#8E2A8B]/20 focus:border-[#8E2A8B] outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-gray-700 block mb-1">
                      Phone Number
                    </label>
                    <input
                      type="text"
                      placeholder="+91 9876543210"
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                      className="w-full border border-gray-300 rounded-lg px-3 py-2 text-xs focus:ring-2 focus:ring-[#8E2A8B]/20 focus:border-[#8E2A8B] outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-[#8E2A8B] block mb-1">
                      Place of Supply (State) *
                    </label>
                    <select
                      value={placeOfSupply}
                      onChange={(e) => setPlaceOfSupply(e.target.value)}
                      className="w-full border border-[#8E2A8B]/40 rounded-lg px-3 py-2 text-xs font-bold bg-white text-[#2D1B4E] focus:ring-2 focus:ring-[#8E2A8B]/20 outline-none"
                    >
                      {INDIAN_STATES.map((state) => (
                        <option key={state} value={state}>
                          {state} {state === "Tamil Nadu" ? "(CGST + SGST)" : "(IGST)"}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="md:col-span-2">
                    <label className="text-xs font-bold text-gray-700 block mb-1">
                      Billing Address *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="Street address, building, suite"
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      className="w-full border border-gray-300 rounded-lg px-3 py-2 text-xs focus:ring-2 focus:ring-[#8E2A8B]/20 focus:border-[#8E2A8B] outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-gray-700 block mb-1">
                      City & Pincode *
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        required
                        placeholder="City"
                        value={city}
                        onChange={(e) => setCity(e.target.value)}
                        className="w-2/3 border border-gray-300 rounded-lg px-3 py-2 text-xs focus:ring-2 focus:ring-[#8E2A8B]/20 focus:border-[#8E2A8B] outline-none"
                      />
                      <input
                        type="text"
                        required
                        placeholder="Pincode"
                        value={pincode}
                        onChange={(e) => setPincode(e.target.value)}
                        className="w-1/3 border border-gray-300 rounded-lg px-3 py-2 text-xs focus:ring-2 focus:ring-[#8E2A8B]/20 focus:border-[#8E2A8B] outline-none"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* SECTION 2: Product Selection */}
              <div className="bg-gray-50/70 p-5 rounded-2xl border border-gray-100 space-y-4">
                <h4 className="text-sm font-black text-[#2D1B4E] uppercase tracking-wider flex items-center gap-2">
                  <Building size={16} className="text-[#8E2A8B]" />
                  2. Product Selection
                </h4>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="offline-invoice-product-search"
                      className="text-xs font-bold text-gray-700 block mb-1"
                    >
                      Search Products
                    </label>
                    <div className="relative">
                      <Search
                        size={15}
                        className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
                      />
                      <input
                        id="offline-invoice-product-search"
                        type="search"
                        value={productSearch}
                        onChange={(e) => setProductSearch(e.target.value)}
                        placeholder="Search by product name or SKU"
                        className="w-full border border-gray-300 rounded-lg pl-9 pr-3 py-2 text-xs focus:ring-2 focus:ring-[#8E2A8B]/20 focus:border-[#8E2A8B] outline-none bg-white"
                      />
                    </div>
                  </div>
                  <div>
                    <label
                      htmlFor="offline-invoice-product-category"
                      className="text-xs font-bold text-gray-700 block mb-1"
                    >
                      Filter by Category
                    </label>
                    <select
                      id="offline-invoice-product-category"
                      value={productCategory}
                      onChange={(e) => setProductCategory(e.target.value)}
                      className="w-full border border-gray-300 rounded-lg px-3 py-2 text-xs focus:ring-2 focus:ring-[#8E2A8B]/20 outline-none bg-white"
                    >
                      <option value="">All Categories</option>
                      {categories.map((category) => (
                        <option key={category} value={category}>
                          {category}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="flex flex-col lg:flex-row gap-3 items-end">
                  <div className="flex-1">
                    <label className="text-xs font-bold text-gray-700 block mb-1">
                      Select Product ({filteredProducts.length})
                    </label>
                    <select
                      value={selectedProductId}
                      onChange={(e) => {
                        const productId = e.target.value;
                        setSelectedProductId(productId);
                        setSelectedDiscountPercentage(
                          getProductOfferPercentage(
                            products.find((product) => product.id === productId)
                          )
                        );
                        setSelectedVariant(null);
                      }}
                      className="w-full border border-gray-300 rounded-lg px-3 py-2 text-xs focus:ring-2 focus:ring-[#8E2A8B]/20 outline-none bg-white"
                    >
                      <option value="">-- Choose Product --</option>
                      {Object.entries(groupedProducts).map(
                        ([category, categoryProducts]) => (
                          <optgroup key={category} label={category}>
                            {categoryProducts.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name} (₹{p.price} | GST: {invoiceGstRate === "" ? p.gst_rate || 0 : invoiceGstRate}%)
                              </option>
                            ))}
                          </optgroup>
                        )
                      )}
                    </select>
                    {filteredProducts.length === 0 && (
                      <p className="mt-1 text-xs text-gray-500">
                        No products match your search and category.
                      </p>
                    )}
                  </div>

                  <div className="w-32">
                    <label
                      htmlFor="offline-invoice-product-discount"
                      className="text-xs font-bold text-gray-700 block mb-1"
                    >
                      Product Discount (%)
                    </label>
                    <input
                      id="offline-invoice-product-discount"
                      type="number"
                      min={0}
                      max={100}
                      step="0.01"
                      value={selectedDiscountPercentage}
                      disabled={!selectedProductId}
                      onChange={(e) => {
                        const percentage = Number(e.target.value);
                        if (Number.isFinite(percentage)) {
                          setSelectedDiscountPercentage(
                            Math.min(100, Math.max(0, percentage))
                          );
                        }
                      }}
                      className="w-full border border-gray-300 rounded-lg px-3 py-2 text-xs font-bold focus:ring-2 focus:ring-[#8E2A8B]/20 outline-none text-center disabled:bg-gray-100 disabled:text-gray-400"
                    />
                    <span className="text-[10px] text-gray-400">
                      Offer percentage; editable
                    </span>
                  </div>

                  {/* Variant Selection if available */}
                  {selectedProductId &&
                    products.find((p) => p.id === selectedProductId)?.variants && (
                      <div className="w-48">
                        <label className="text-xs font-bold text-gray-700 block mb-1">
                          Variant
                        </label>
                        <select
                          onChange={(e) => {
                            const prod = products.find(
                              (p) => p.id === selectedProductId
                            );
                            const varMatch = prod?.variants?.find(
                              (v) => v.weight === e.target.value
                            );
                            setSelectedVariant(varMatch || null);
                          }}
                          className="w-full border border-gray-300 rounded-lg px-3 py-2 text-xs focus:ring-2 focus:ring-[#8E2A8B]/20 outline-none bg-white"
                        >
                          <option value="">Default Variant</option>
                          {products
                            .find((p) => p.id === selectedProductId)
                            ?.variants?.map((v: any, idx: number) => (
                              <option key={idx} value={v.weight}>
                                {v.weight} (₹{v.price})
                              </option>
                            ))}
                        </select>
                      </div>
                    )}

                  <div className="w-24">
                    <label className="text-xs font-bold text-gray-700 block mb-1">
                      Quantity
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={selectedQty}
                      onChange={(e) =>
                        setSelectedQty(Math.max(1, Number(e.target.value)))
                      }
                      className="w-full border border-gray-300 rounded-lg px-3 py-2 text-xs focus:ring-2 focus:ring-[#8E2A8B]/20 outline-none text-center font-bold"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={handleAddItem}
                    disabled={!selectedProductId}
                    className="bg-[#8E2A8B] hover:bg-[#2D1B4E] text-white px-5 py-2 rounded-lg font-bold text-xs transition-colors flex items-center gap-1 shadow-sm disabled:opacity-50"
                  >
                    <Plus size={16} /> Add Product
                  </button>
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => setShowCustomItemForm((visible) => !visible)}
                    className="text-xs font-bold text-[#8E2A8B] hover:text-[#2D1B4E]"
                  >
                    {showCustomItemForm ? "Cancel invoice-only item" : "+ Add invoice-only item"}
                  </button>
                </div>
                {showCustomItemForm && (
                  <div className="grid grid-cols-1 sm:grid-cols-5 gap-3 rounded-lg border border-purple-200 bg-purple-50 p-4">
                    <input
                      type="text"
                      aria-label="Invoice-only item name"
                      placeholder="Item name"
                      value={customItemName}
                      onChange={(e) => setCustomItemName(e.target.value)}
                      className="border border-gray-300 rounded-lg px-3 py-2 text-xs sm:col-span-2"
                    />
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      aria-label="Invoice-only item unit price"
                      placeholder="Unit price (₹)"
                      value={customItemPrice}
                      onChange={(e) => setCustomItemPrice(e.target.value)}
                      className="border border-gray-300 rounded-lg px-3 py-2 text-xs"
                    />
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step="0.01"
                      aria-label="Invoice-only item GST rate"
                      placeholder="GST %"
                      value={customItemGstRate}
                      onChange={(e) => setCustomItemGstRate(e.target.value)}
                      className="border border-gray-300 rounded-lg px-3 py-2 text-xs"
                    />
                    <div className="flex gap-2">
                      <input
                        type="number"
                        min={1}
                        step={1}
                        aria-label="Invoice-only item quantity"
                        value={customItemQuantity}
                        onChange={(e) => setCustomItemQuantity(Number(e.target.value))}
                        className="w-20 border border-gray-300 rounded-lg px-3 py-2 text-xs"
                      />
                      <button
                        type="button"
                        onClick={handleAddCustomItem}
                        className="flex-1 bg-[#8E2A8B] text-white rounded-lg px-3 py-2 text-xs font-bold"
                      >
                        Add
                      </button>
                    </div>
                    <p className="sm:col-span-5 text-[10px] text-gray-500">
                      This item is added to this invoice only and will not appear in the website catalog.
                    </p>
                  </div>
                )}

                {/* Line Items Table */}
                <div className="bg-white rounded-xl border border-gray-200 overflow-x-auto">
                  <table className="w-full min-w-[760px] text-left text-xs">
                    <thead className="bg-gray-100 text-gray-700 font-bold uppercase border-b border-gray-200">
                      <tr>
                        <th className="px-4 py-2.5">Product</th>
                        <th className="px-4 py-2.5 text-center">Unit Price</th>
                        <th className="px-4 py-2.5 text-center">Discount %</th>
                        <th className="px-4 py-2.5 text-center">Qty</th>
                        <th className="px-4 py-2.5 text-center">GST Rate</th>
                        <th className="px-4 py-2.5 text-right">Subtotal</th>
                        <th className="px-4 py-2.5 text-center">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {lineItems.map((item, index) => {
                        const builtCustom = buildCustomizationData(item);
                        const itemSub =
                          item.price * item.quantity +
                          (builtCustom?.isCustomized
                            ? Number(builtCustom.customizationCharge || 0)
                            : 0);
                        return (
                          <tr key={index} className="hover:bg-gray-50">
                            <td className="px-4 py-3">
                              <input
                                type="text"
                                aria-label={`Product name for item ${index + 1}`}
                                value={item.name}
                                onChange={(e) => handleUpdateName(index, e.target.value)}
                                className="w-full border border-gray-300 rounded px-2 py-1 text-xs font-bold text-gray-800 focus:ring-2 focus:ring-[#8E2A8B]/20 focus:border-[#8E2A8B] outline-none"
                              />
                              {item.selectedVariant && (
                                <span className="text-[10px] text-purple-600 mt-0.5 block font-normal">
                                  ({item.selectedVariant.weight})
                                </span>
                              )}
                              <div className="flex items-center gap-2 mt-1.5">
                                {!item.isCustomItem && <button
                                  type="button"
                                  id={`engraving-toggle-${index}`}
                                  onClick={() => handleToggleEngraving(index)}
                                  className={`text-[10px] font-semibold px-2 py-0.5 rounded border transition-colors ${
                                    item.engraving
                                      ? "bg-[#8E2A8B] text-white border-[#8E2A8B]"
                                      : "bg-white text-[#8E2A8B] border-[#8E2A8B] hover:bg-[#8E2A8B]/10"
                                  }`}
                                >
                                  {item.engraving ? "✓ Engraving" : "+ Engraving"}
                                </button>}
                                {!item.isCustomItem && item.engraving && (
                                  <span className="text-[10px] font-bold uppercase tracking-wide bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded">
                                    Engraving +₹{ENGRAVING_CHARGE_PER_PIECE * item.quantity}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="px-4 py-3 text-center">
                              {item.discountPercentage > 0 && (
                                <span className="block text-[10px] text-gray-400 line-through">
                                  ₹{item.basePrice.toLocaleString("en-IN")}
                                </span>
                              )}
                              <input
                                type="number"
                                min={0}
                                step="0.01"
                                aria-label={`Unit price for ${item.name}`}
                                value={item.price}
                                onChange={(e) =>
                                  handleUpdatePrice(index, Number(e.target.value))
                                }
                                className="w-24 border border-gray-300 rounded px-2 py-0.5 text-center font-bold focus:ring-2 focus:ring-[#8E2A8B]/20 focus:border-[#8E2A8B] outline-none"
                              />
                            </td>
                            <td className="px-4 py-3 text-center">
                              <div className="inline-flex items-center gap-1">
                                <input
                                  type="number"
                                  min={0}
                                  max={100}
                                  step="0.01"
                                  aria-label={`Discount percentage for ${item.name}`}
                                  value={item.discountPercentage}
                                  onChange={(e) =>
                                    handleUpdateDiscountPercentage(
                                      index,
                                      Number(e.target.value)
                                    )
                                  }
                                  className="w-16 border border-gray-300 rounded px-2 py-0.5 text-center font-bold"
                                />
                                <span>%</span>
                              </div>
                            </td>
                            <td className="px-4 py-3 text-center">
                              <input
                                type="number"
                                min={1}
                                value={item.quantity}
                                onChange={(e) =>
                                  handleUpdateQty(
                                    index,
                                    Number(e.target.value)
                                  )
                                }
                                className="w-16 border border-gray-300 rounded px-2 py-0.5 text-center font-bold"
                              />
                            </td>
                            <td className="px-4 py-3 text-center">
                              {item.isCustomItem ? (
                                <input
                                  type="number"
                                  min={0}
                                  max={100}
                                  step="0.01"
                                  aria-label={`GST rate for ${item.name}`}
                                  value={item.gst_rate}
                                  onChange={(e) => {
                                    const rate = Number(e.target.value);
                                    if (Number.isFinite(rate) && rate >= 0 && rate <= 100) {
                                      setLineItems((prev) =>
                                        prev.map((line, lineIndex) =>
                                          lineIndex === index ? { ...line, gst_rate: rate } : line
                                        )
                                      );
                                    }
                                  }}
                                  className="w-16 border border-gray-300 rounded px-1 py-0.5 text-center"
                                />
                              ) : (
                                <>{invoiceGstRate === "" ? item.gst_rate : invoiceGstRate}%</>
                              )}
                            </td>
                            <td className="px-4 py-3 text-right font-bold text-gray-900">
                              <input
                                type="number"
                                min={0}
                                step="0.01"
                                aria-label={`Subtotal for ${item.name}`}
                                value={Math.round(itemSub * 100) / 100}
                                onChange={(e) =>
                                  handleUpdateSubtotal(index, Number(e.target.value))
                                }
                                className="w-28 border border-gray-300 rounded px-2 py-0.5 text-right font-bold focus:ring-2 focus:ring-[#8E2A8B]/20 focus:border-[#8E2A8B] outline-none"
                              />
                            </td>
                            <td className="px-4 py-3 text-center">
                              <button
                                type="button"
                                onClick={() => handleRemoveItem(index)}
                                className="text-red-500 hover:text-red-700 p-1"
                              >
                                <Trash2 size={16} />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                      {lineItems.length === 0 && (
                        <tr>
                          <td
                            colSpan={7}
                            className="px-4 py-8 text-center text-gray-400 italic"
                          >
                            No products added to invoice yet.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* SECTION 3: Discounts, Shipping & Payments */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="bg-gray-50/70 p-5 rounded-2xl border border-gray-100 space-y-4">
                  <h4 className="text-sm font-black text-[#2D1B4E] uppercase tracking-wider flex items-center gap-2">
                    <DollarSign size={16} className="text-[#8E2A8B]" />
                    3. Discount & Shipping
                  </h4>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="text-xs font-bold text-gray-700 block mb-1">
                        Discount (₹)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={discountAmount}
                        onChange={(e) =>
                          setDiscountAmount(
                            Math.max(0, Number(e.target.value))
                          )
                        }
                        className="w-full border border-gray-300 rounded-lg px-3 py-2 text-xs font-bold focus:ring-2 focus:ring-[#8E2A8B]/20 outline-none"
                      />
                      <span className="text-[10px] text-gray-400">
                        Applied before GST
                      </span>
                    </div>
                    <div>
                      <label className="text-xs font-bold text-gray-700 block mb-1">
                        Shipping Fee (₹)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={shippingFee}
                        onChange={(e) =>
                          setShippingFee(Math.max(0, Number(e.target.value)))
                        }
                        className="w-full border border-gray-300 rounded-lg px-3 py-2 text-xs font-bold focus:ring-2 focus:ring-[#8E2A8B]/20 outline-none"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-bold text-gray-700 block mb-1">
                        GST Rate (%)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        step="0.01"
                        placeholder="Use product rates"
                        value={invoiceGstRate}
                        onChange={(e) =>
                          setInvoiceGstRate(
                            e.target.value === "" ? "" : Number(e.target.value)
                          )
                        }
                        className="w-full border border-gray-300 rounded-lg px-3 py-2 text-xs font-bold focus:ring-2 focus:ring-[#8E2A8B]/20 outline-none"
                      />
                      <span className="text-[10px] text-gray-400">
                        Overrides product GST rates for this invoice
                      </span>
                    </div>
                  </div>

                  <div className="pt-2">
                    <label className="text-xs font-bold text-gray-700 block mb-1">
                      Payment Method & Status
                    </label>
                    <div className="grid grid-cols-2 gap-3">
                      <select
                        value={paymentMethod}
                        onChange={(e) => setPaymentMethod(e.target.value)}
                        className="border border-gray-300 rounded-lg px-3 py-2 text-xs font-bold bg-white"
                      >
                        <option value="Cash">Cash</option>
                        <option value="UPI">UPI</option>
                        <option value="Bank Transfer">Bank Transfer</option>
                        <option value="Card">Card</option>
                        <option value="Other">Other</option>
                      </select>

                      <select
                        value={paymentStatus}
                        onChange={(e) =>
                          setPaymentStatus(e.target.value as any)
                        }
                        className="border border-gray-300 rounded-lg px-3 py-2 text-xs font-bold bg-white"
                      >
                        <option value="paid">Paid</option>
                        <option value="pending">Pending</option>
                        <option value="partial">Partial</option>
                      </select>
                    </div>
                  </div>

                  {paymentStatus === "partial" && (
                    <div>
                      <label className="text-xs font-bold text-gray-700 block mb-1">
                        Amount Paid (₹)
                      </label>
                      <input
                        type="number"
                        min={0.01}
                        step="0.01"
                        value={amountPaid}
                        onChange={(e) => setAmountPaid(Number(e.target.value))}
                        className="w-full border border-gray-300 rounded-lg px-3 py-2 text-xs font-bold focus:ring-2 focus:ring-[#8E2A8B]/20 outline-none"
                      />
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs font-bold text-gray-700 block mb-1">
                        Payment Reference / UTR
                      </label>
                      <input
                        type="text"
                        placeholder="Transaction ID / Cash Ref"
                        value={paymentReference}
                        onChange={(e) => setPaymentReference(e.target.value)}
                        className="w-full border border-gray-300 rounded-lg px-3 py-2 text-xs focus:ring-2 focus:ring-[#8E2A8B]/20 outline-none"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-bold text-gray-700 block mb-1">
                        Invoice Date
                      </label>
                      <input
                        type="date"
                        value={invoiceDate}
                        onChange={(e) => setInvoiceDate(e.target.value)}
                        className="w-full border border-gray-300 rounded-lg px-3 py-2 text-xs focus:ring-2 focus:ring-[#8E2A8B]/20 outline-none bg-white font-bold"
                      />
                    </div>
                  </div>
                </div>

                {/* SECTION 4: Live Server-Calculated Price Preview */}
                <div className="bg-purple-900 text-white p-5 rounded-2xl flex flex-col justify-between shadow-lg">
                  <div>
                    <div className="flex items-center justify-between border-b border-purple-700 pb-3 mb-4">
                      <h4 className="text-sm font-black uppercase tracking-wider flex items-center gap-2 text-purple-200">
                        <Sparkles size={16} className="text-purple-300" />
                        Server Pricing Breakdown
                      </h4>
                      {isPreviewLoading && (
                        <span className="text-[10px] bg-purple-800 text-purple-200 px-2 py-0.5 rounded animate-pulse">
                          Calculating...
                        </span>
                      )}
                    </div>

                    {preview ? (
                      <div className="space-y-2 text-xs">
                        <div className="flex justify-between text-purple-200">
                          <span>Subtotal:</span>
                          <span className="font-bold">
                            ₹{preview.subtotal?.toLocaleString()}
                          </span>
                        </div>

                        {preview.discount > 0 && (
                          <div className="flex justify-between text-emerald-300">
                            <span>Discount (Before GST):</span>
                            <span className="font-bold">
                              -₹{preview.discount?.toLocaleString()}
                            </span>
                          </div>
                        )}

                        <div className="flex justify-between text-purple-100 font-bold border-t border-purple-800/80 pt-1.5">
                          <span>Taxable Amount:</span>
                          <span>
                            ₹{preview.taxableAmount?.toLocaleString()}
                          </span>
                        </div>

                        {preview.cgst > 0 && (
                          <div className="flex justify-between text-purple-300 text-[11px]">
                            <span>CGST (Intra-state):</span>
                            <span>₹{preview.cgst}</span>
                          </div>
                        )}

                        {preview.sgst > 0 && (
                          <div className="flex justify-between text-purple-300 text-[11px]">
                            <span>SGST (Intra-state):</span>
                            <span>₹{preview.sgst}</span>
                          </div>
                        )}

                        {preview.igst > 0 && (
                          <div className="flex justify-between text-purple-300 text-[11px]">
                            <span>IGST (Inter-state):</span>
                            <span>₹{preview.igst}</span>
                          </div>
                        )}

                        {preview.shippingFee > 0 && (
                          <div className="flex justify-between text-purple-200">
                            <span>Shipping Fee:</span>
                            <span>₹{preview.shippingFee}</span>
                          </div>
                        )}

                        {preview.shippingTax > 0 && (
                          <div className="flex justify-between text-purple-300 text-[11px]">
                            <span>GST on Shipping:</span>
                            <span>₹{preview.shippingTax}</span>
                          </div>
                        )}

                        <div className="border-t border-purple-700 pt-3 mt-3 flex justify-between items-baseline">
                          <span className="text-sm font-black text-white">
                            Grand Total:
                          </span>
                          <span className="text-2xl font-black text-amber-300">
                            ₹{preview.grandTotal?.toLocaleString()}
                          </span>
                        </div>
                      </div>
                    ) : (
                      <div className="text-center py-8 text-purple-300/60 italic text-xs">
                        Add a product above to set its discount percentage and calculate invoice pricing.
                      </div>
                    )}
                  </div>

                  <div className="pt-4 border-t border-purple-800">
                    {errorMessage && (
                      <div
                        ref={submitErrorRef}
                        role="alert"
                        className="mb-3 p-3 bg-red-100 border border-red-300 rounded-lg text-red-800 text-xs font-bold"
                      >
                        {errorMessage}
                      </div>
                    )}
                    <button
                      type="submit"
                      disabled={
                        isSubmitting ||
                        lineItems.length === 0 ||
                        !customerName.trim()
                      }
                      className="w-full bg-amber-400 hover:bg-amber-300 text-[#2D1B4E] font-black py-3 rounded-xl transition-all shadow-lg hover:shadow-xl disabled:opacity-40 disabled:hover:bg-amber-400 flex items-center justify-center gap-2 text-sm"
                    >
                      {isSubmitting ? (
                        <>
                          <div className="w-4 h-4 border-2 border-[#2D1B4E]/30 border-t-[#2D1B4E] rounded-full animate-spin"></div>
                          {editingOrder ? "Saving Invoice..." : "Generating Invoice..."}
                        </>
                      ) : (
                        <>
                          <CheckCircle size={18} />
                          {editingOrder
                            ? "Save Invoice Changes"
                            : "Generate & Issue Invoice"}
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
