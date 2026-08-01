import axios from "axios";

// .env
// KHALTI_SECRET_KEY=your_secret_key
// KHALTI_GATEWAY_URL=https://dev.khalti.com   (sandbox) or https://khalti.com (live)
// BACKEND_URL=http://localhost:5000
// CLIENT_URL_1=http://localhost:5173

const KHALTI_BASE = `${process.env.KHALTI_GATEWAY_URL}/api/v2/epayment`;
const KHALTI_PUBLIC_KEY = process.env.KHALTI_PUBLIC_KEY;
const KHALTI_SECRET_KEY = process.env.KHALTI_SECRET_KEY;

const headers = {
  Authorization: `Key ${KHALTI_SECRET_KEY}`,
  "Content-Type": "application/json",
};

/**
 * Initiate a Khalti payment.
 * amount must be in paisa (NPR * 100).
 */
export const initiateKhaltiPayment = async ({
  amount,
  purchaseOrderId,
  purchaseOrderName,
  customerInfo,
}) => {
  const payload = {
    return_url: `${process.env.BACKEND_URL}/api/payment/khalti/verify`, // this is the callback URL that Khalti will redirect to after payment
    website_url: process.env.CLIENT_URL_1,
    amount, // paisa
    purchase_order_id: purchaseOrderId,
    purchase_order_name: purchaseOrderName,
    customer_info: customerInfo, // { name, email, phone }
  };
  console.log("Initiating Khalti payment with payload:", payload);
  const { data } = await axios.post(`${KHALTI_BASE}/initiate/`, payload, {
    headers,
  });

  // data => { pidx, payment_url, expires_at, expires_in }
  return data;
};

/**
 * Verify (lookup) a Khalti payment by pidx.
 * ALWAYS call this server-side before marking an order as paid —
 * never trust the redirect query params alone.
 */
export const verifyKhaltiPayment = async (pidx) => {
  try {
    const { data } = await axios.post(
      `${KHALTI_BASE}/lookup/`,
      { pidx },
      { headers },
    );
    // data.status => "Completed" | "Pending" | "Expired" | "User canceled" | "Refunded" | "Partially Refunded"
    return data;
  } catch (err) {
    // Surface the gateway response for easier debugging
    const remote = err.response?.data || err.message || err;
    console.error("Khalti lookup error for pidx:", pidx, remote);
    // Throw a richer error so callers can inspect it
    const e = new Error("Khalti lookup failed");
    e.details = remote;
    throw e;
  }
};
