export type Lang = "en" | "es";

const STRINGS = {
  lead_saved: {
    en: "Got it, I've saved your information. A licensed agent will follow up.",
    es: "Listo, guardé su información. Un agente con licencia se comunicará con usted.",
  },
  lead_updated: {
    en: "Thanks, I've added this to the request you already have with us.",
    es: "Gracias, agregué esto a la solicitud que ya tiene con nosotros.",
  },
  bad_phone: {
    en: "I couldn't understand that phone number. Please ask the caller to repeat it, digit by digit.",
    es: "No entendí bien ese número de teléfono. Pídale a la persona que lo repita, dígito por dígito.",
  },
  confirm_phone: {
    en: "Not saved yet. Read the number back to the caller digit by digit: {phone}. Ask if it's correct, then call again with phone_confirmed true.",
    es: "Todavía no se guardó. Repita el número dígito por dígito: {phone}. Pregunte si es correcto y vuelva a llamar con phone_confirmed en true.",
  },
  confirm_email: {
    en: "Not saved yet. Spell the email back to the caller: {email}. Ask if it's correct, then call again with email_confirmed true.",
    es: "Todavía no se guardó. Deletree el correo: {email}. Pregunte si es correcto y vuelva a llamar con email_confirmed en true.",
  },
  bad_email: {
    en: "That email doesn't look complete. Ask the caller to spell it again, letter by letter.",
    es: "Ese correo no parece completo. Pídale que lo deletree de nuevo, letra por letra.",
  },
  bad_input: {
    en: "Some details were missing or unclear: {fields}. Please ask the caller for them.",
    es: "Faltan o no están claros algunos datos: {fields}. Por favor pídaselos a la persona.",
  },
  message_saved: {
    en: "I've passed your message to the office. Someone will call you back, usually within one business day.",
    es: "Pasé su mensaje a la oficina. Alguien le devolverá la llamada, normalmente en un día hábil.",
  },
  claims_number: {
    en: "For a claim, you can also call {carrier} claims, available 24/7, at {number}.",
    es: "Para un reclamo, también puede llamar a reclamos de {carrier}, disponible las 24 horas, al {number}.",
  },
  slots_offer: {
    en: "Available times: {list}.",
    es: "Horarios disponibles: {list}.",
  },
  no_slots: {
    en: "No agent has an opening in the next few business days. Offer to take a message so an agent calls back.",
    es: "Ningún agente tiene horario disponible en los próximos días hábiles. Ofrezca tomar un mensaje para que un agente devuelva la llamada.",
  },
  no_agents: {
    en: "No agent is set up for this request yet. Take a message instead.",
    es: "Todavía no hay un agente asignado para este tipo de solicitud. Tome un mensaje en su lugar.",
  },
  slot_taken: {
    en: "That time was just taken. Offer these instead: {list}.",
    es: "Ese horario se acaba de ocupar. Ofrezca estos en su lugar: {list}.",
  },
  booked: {
    en: "You're booked with {agent} on {when}. {contact}",
    es: "Quedó agendado con {agent} el {when}. {contact}",
  },
  booked_contact_phone: {
    en: "{agent} will call you at {phone}.",
    es: "{agent} le llamará al {phone}.",
  },
  booked_contact_office: {
    en: "We'll see you at our office.",
    es: "Le esperamos en nuestra oficina.",
  },
  booked_email: {
    en: "A confirmation is on its way to your email.",
    es: "Le enviamos una confirmación a su correo electrónico.",
  },
  booking_failed: {
    en: "I couldn't finish booking. Take a message so an agent calls back to schedule.",
    es: "No pude completar la cita. Tome un mensaje para que un agente devuelva la llamada y la agende.",
  },
  unknown_lead: {
    en: "I couldn't find that request. Call create_lead first, then book.",
    es: "No encontré esa solicitud. Primero use create_lead y después agende.",
  },
} as const;

export type StringKey = keyof typeof STRINGS;

export function t(lang: Lang, key: StringKey, vars: Record<string, string> = {}): string {
  return STRINGS[key][lang].replace(/\{(\w+)\}/g, (_, k: string) => vars[k] ?? "");
}
