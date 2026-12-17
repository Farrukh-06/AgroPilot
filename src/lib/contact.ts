/** AgroPilot's own WhatsApp Business number (077 567 60 70). Access requests during the pilot go here. */
export const SALES_WHATSAPP = "994775676070";

const ACCESS_MESSAGE = "Salam! AgroPilot-dan istifadə etmək istəyirəm.\nBiznesim: \nRayon: ";

/** wa.me link that opens a chat with AgroPilot, prefilled with an access request. */
export function accessRequestUrl(message = ACCESS_MESSAGE) {
  return `https://wa.me/${SALES_WHATSAPP}?text=${encodeURIComponent(message)}`;
}
