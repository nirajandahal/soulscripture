// Seed sample library so Soul Scripture works immediately on first load.
// Includes real Sanskrit (Rigveda & Atharvaveda) and Nepali reflection excerpts.
window.SEED_BOOKS = [
  {
    id: 'seed-rigveda',
    title: 'ऋग्वेद — Rigveda (Sample)',
    author: 'Vedic Rishis',
    language: 'sanskrit',
    coverGradient: 'linear-gradient(155deg, #4b1d08 0%, #8f3709 55%, #c95817 100%)',
    coverMark: '॥ ऋ ॥',
    description: 'Ancient collection of Vedic Sanskrit hymns organized into Mandalas. Pre-loaded sample with Mandalas 1, 3, and 10.',
    source: 'sample',
    isBookmarked: true,
    createdAt: Date.now() - 86400000 * 3,
    chapters: [
      {
        index: 0,
        title: 'अध्याय १ — अग्नि मण्डल (Agni Sukta 1.1)',
        content: `॥ ऋग्वेद १.१ ॥ (मधुच्छन्दा वैश्वामित्रः)

अग्निमीळे पुरोहितं यज्ञस्य देवमृत्विजम् ।
होतारं रत्नधातमम् ॥ १ ॥

I glorify Agni, the high priest of the sacrifice, the divine, the ministrant, who presents the oblation to the gods, and is the possessor of great wealth.

अग्निः पूर्वेभिरृषिभिरीड्यो नूतनैरुत ।
स देवाँ एह वक्षति ॥ २ ॥

May that Agni, who is to be celebrated by both ancient and modern sages, conduct the gods hither.

अग्निना रयिमश्नवत् पोषमेव दिवेदिवे ।
यशसं वीरवत्तमम् ॥ ३ ॥

Through Agni the worshipper obtains that affluence which increases day by day, which is the source of fame and the multiplier of mankind.

अग्ने यं यज्ञमध्वरं विश्वतः परिभूरसि ।
स इद्देवेषु गच्छति ॥ ४ ॥

Agni, the unobstructed sacrifice of which thou art on every side the protector, assuredly reaches the gods.

अग्निर्होता कविक्रतुः सत्यश्चित्रश्रवस्तमः ।
देवो देवेभिरा गमत् ॥ ५ ॥

May Agni, the presenter of oblations, the possessor of knowledge, who is true, renowned, and divine, come hither with the gods.`,
        summary: `1. **Invocation to Agni**: Agni (sacred fire) is honored as the priest, messenger, and carrier of offerings between humanity and the divine.
2. **Timeless Tradition**: Both ancient and contemporary sages revere Agni, showing continuity of wisdom across generations.
3. **Blessings & Prosperity**: Devotion and disciplined action lead to steady growth, vitality, and abundance day by day.
4. **Integrity of Offering**: Any sacred effort guarded with sincerity and truthfulness reaches its highest purpose.
5. **Divine Wisdom**: Agni represents *kavikratu* — the insight and truthful will that illuminates ritual and daily life.`
      },
      {
        index: 1,
        title: 'अध्याय २ — गायत्री मन्त्र (Gayatri Sukta 3.62)',
        content: `॥ ऋग्वेद ३.६२.१० ॥ (विश्वामित्रो गाथिनः)

ॐ भूर्भुवः स्वः ।
तत्सवितुर्वरेण्यं भर्गो देवस्य धीमहि ।
धियो यो नः प्रचोदयात् ॥ १० ॥

We meditate upon the adorable glory of the radiant Savitr (the Divine Sun, source of all light and life). May that divine illumination inspire, sharpen, and guide our intellect.

अर्वाञ्चो नः सोमास आ यान्तु ।
पुषन्निमं नः परि पाहि मार्गम् ।

This hymn of Visvamitra is among the most celebrated mantras in the Vedic tradition. Unlike prayers asking only for external wealth, it asks directly for clarity of mind, righteous discernment, and inner awakening.

Key contemplation: True prosperity begins when our understanding (dhī) is lit by truth, steadiness, and compassion.`
      },
      {
        index: 2,
        title: 'अध्याय ३ — नासदीय सूक्त (Hymn of Creation 10.129)',
        content: `॥ ऋग्वेद १०.१२९ ॥ (प्रजापतिः परमेष्ठी)

नासदासीन्नो सदासीत्तदानीं नासीद्रजो नो व्योमा परो यत् ।
किमावरीवः कुह कस्य शर्मन्नम्भः किमासीद्गहनं गभीरम् ॥ १ ॥

Then neither non-existence nor existence was there; there was neither the realm of space nor the sky which is beyond. What stirred? Where? Under whose shelter? Was there water, deep and unfathomable?

न मृत्युरासीदमृतं न तर्हि न रात्र्या अह्न आसीत्प्रकेतः ।
आनीदवातं स्वधया तदेकं तस्माद्धान्यन्न परः किंचनास ॥ २ ॥

Death was not then, nor was there anything immortal; no sign was there of day or night. That One Thing, breathless, breathed by its own nature: apart from it there was nothing whatsoever.

इयं विसृष्टिर्यत आबभूव यदि वा दधे यदि वा न ।
यो अस्याध्यक्षः परमे व्योमन्त्सो अङ्ग वेद यदि वा न वेद ॥ ७ ॥

Whence this creation has arisen — perhaps it formed itself, or perhaps it did not — the One who looks down on it in the highest heaven, only He knows — or perhaps even He knows not.

This remarkable hymn stands out for its philosophical humility: rather than forcing dogmatic certainty, it honors the vastness and mystery of existence itself.`
      }
    ]
  },
  {
    id: 'seed-atharvaveda',
    title: 'अथर्ववेद — Atharvaveda (Sample)',
    author: 'Atharvan & Angiras',
    language: 'sanskrit',
    coverGradient: 'linear-gradient(155deg, #c74720 0%, #ea783f 55%, #f4b278 100%)',
    coverMark: 'ॐ',
    description: 'Hymns of harmony, healing, inner peace, and reverence for the living Earth (Prithvi Sukta).',
    source: 'sample',
    isBookmarked: false,
    createdAt: Date.now() - 86400000 * 2,
    chapters: [
      {
        index: 0,
        title: 'अध्याय १ — पृथ्वी सूक्त (Hymn to the Earth 12.1)',
        content: `॥ अथर्ववेद १२.१ ॥

सत्यं बृहदृतमुग्रं दीक्षा तपो ब्रह्म यज्ञः पृथिवीं धारयन्ति ।
सा नो भूतस्य भव्यस्य पत्न्युरुं लोकं पृथिवी नः कृणोतु ॥ १ ॥

Truth, boundless Cosmic Order, consecration, austerity, spiritual wisdom, and selfless sacrifice sustain the Earth. May this Earth, mistress of past and future, make a wide and welcoming space for us.

माता भूमिः पुत्रो अहं पृथिव्याः ।
Earth is my mother, and I am her child.

यत्ते भूमे विखनामि क्षिप्रं तदपि रोहतु ।
मा ते मर्म विमृग्वरि मा ते हृदयमर्पिपम् ॥ ३५ ॥

Whatever I dig from thee, O Earth, may it quickly grow again. May I never pierce thy vital spots, nor cause pain to thy heart.

This ancient ecological prayer reminds us to live with gratitude, restraint, and deep responsibility toward nature.`
      },
      {
        index: 1,
        title: 'अध्याय २ — शान्ति पाठ (Prayer for Harmony 19.9)',
        content: `॥ अथर्ववेद १९.९.१४ ॥

शान्तिः पृथिवी शान्तिरन्तरिक्षं शान्तिर्द्यौः शान्तिरापः शान्तिरोषधयः शान्तिर्वनस्पतयः ।
शान्तिर्विश्वे मे देवाः शान्तिः सर्वे मे देवाः शान्तिः शान्तिः शान्तिभिः ॥

May peace be on the Earth, peace in the sky, peace in the heavens, peace in the waters, peace in the herbs and trees. May peace prevail in all beings and bring stillness to the restless heart.

सङ्ज्ञानं नः स्वेभिः सङ्ज्ञानमरनेभिः ।
Grant us harmony with our own people, and harmony with strangers as well.

A calm mind recognizes kinship everywhere — within the family, within society, and across the natural world.`
      }
    ]
  },
  {
    id: 'seed-nepali-sample',
    title: 'दैनिक ज्ञान र चिन्तन (Nepali Sample)',
    author: 'Soul Scripture Sample',
    language: 'nepali',
    coverGradient: 'linear-gradient(155deg, #2d3e50 0%, #4b6b82 58%, #e07b39 100%)',
    coverMark: 'ज्ञा',
    description: 'नेपाली भाषामा पढ्ने, अध्याय छुट्याउने, सारांश बनाउने र प्रश्न सोध्ने परीक्षणका लागि नमुना पुस्तक।',
    source: 'sample',
    isBookmarked: false,
    createdAt: Date.now() - 86400000,
    chapters: [
      {
        index: 0,
        title: 'अध्याय १ — शान्त मनको शक्ति',
        content: `शान्त मन नै सच्चा शक्तिको आधार हो। जब हाम्रो मन बाहिरी कोलाहल, तुलना र चिन्ताले भरिन्छ, तब हामीले स्पष्ट निर्णय लिन सक्दैनौं।

दैनिक जीवनमा केही मिनेट मौन बसेर आफ्नो श्वास र विचारको अवलोकन गर्नाले मानसिक थकान कम हुन्छ। प्राचीन पूर्वीय दर्शनहरूले पनि बाह्य विजयभन्दा आत्म-संयम र मनको स्थिरतालाई ठूलो उपलब्धि मानेका छन्।

जब व्यक्तिले स-साना कुरामा धैर्य र कृतज्ञताको अभ्यास गर्छ, तब जीवनका कठिन परिस्थितिहरूमा पनि भित्री सन्तुलन कायम रहन्छ।`
      },
      {
        index: 1,
        title: 'अध्याय २ — कर्म र धैर्य',
        content: `परिणामको अनावश्यक चिन्ताले वर्तमानको कर्म कमजोर बनाउँछ। इमान्दारीपूर्वक आफ्नो दायित्व पूरा गर्नु नै सफलताको सबैभन्दा भरपर्दो बाटो हो।

ठूलो लक्ष्य एकै दिनमा पूरा हुँदैन। हरेक दिन थोरै-थोरै तर निरन्तर प्रयास गर्ने बानीले समयसँगै अद्भुत परिवर्तन ल्याउँछ। पुस्तक पढ्दा पनि हतार नगरी, एक-एक अध्याय बुझेर चिन्तन गर्नु बढी फलदायी हुन्छ।`
      }
    ]
  }
];

window.DAILY_VERSES = [
  {
    sanskrit: 'माता भूमिः पुत्रो अहं पृथिव्याः ।',
    translation: 'Earth is my mother, and I am her child.',
    source: 'Atharvaveda 12.1.12'
  },
  {
    sanskrit: 'तत्सवितुर्वरेण्यं भर्गो देवस्य धीमहि । धियो यो नः प्रचोदयात् ॥',
    translation: 'We meditate on the radiant divine light; may it inspire and illuminate our intellect.',
    source: 'Rigveda 3.62.10 (Gayatri)'
  },
  {
    sanskrit: 'अग्निमीळे पुरोहितं यज्ञस्य देवमृत्विजम् ।',
    translation: 'I honor the sacred fire — the guiding light of every sincere offering and effort.',
    source: 'Rigveda 1.1.1'
  },
  {
    sanskrit: 'शान्त मन नै सच्चा शक्तिको आधार हो।',
    translation: 'A calm mind is the true foundation of inner strength.',
    source: 'Nepali Reflection • Ch. 1'
  }
];
