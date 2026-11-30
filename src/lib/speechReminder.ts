import * as Speech from 'expo-speech';
import { AppLanguage } from '../types/database';

export async function findMatchingVoice(lang: AppLanguage): Promise<string | undefined> {
  try {
    const voices = await Speech.getAvailableVoicesAsync();
    if (!voices || voices.length === 0) {
      return undefined;
    }

    const matchingVoice = voices.find((v) => {
      const l = v.language.toLowerCase();
      const id = v.identifier.toLowerCase();
      if (lang === 'ar') {
        return l.startsWith('ar') || id.includes('ar');
      }
      if (lang === 'en') {
        return l === 'en-us' || l.startsWith('en') || id.includes('eng') || id.includes('english');
      }
      return l === 'fr-fr' || l.startsWith('fr') || id.includes('fra') || id.includes('french');
    });

    return matchingVoice?.identifier;
  } catch {
    return undefined;
  }
}

export async function speakMedicineReminder(medicineName: string, lang: AppLanguage): Promise<void> {
  const langCode = lang === 'ar' ? 'ar-SA' : lang === 'en' ? 'en-US' : 'fr-FR';
  const phrase =
    lang === 'ar'
      ? `حان وقت تناول ${medicineName}`
      : lang === 'en'
        ? `It is time to take ${medicineName}`
        : `Il est temps de prendre ${medicineName}`;

  const voiceIdentifier = await findMatchingVoice(lang);

  Speech.stop();
  Speech.speak(phrase, {
    language: langCode,
    voice: voiceIdentifier,
    rate: 0.9,
  });
}
