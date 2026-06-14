// Singlish to Sinhala Transliteration Engine
// Rules based on phonetic Sinhala mapping (like Helakuru/UCSC transliterator)

const Singlish = {
  // Pure Vowels at the beginning of a syllable
  vowels: {
    'aae': 'ඈ', 'a': 'අ', 'aa': 'ආ', 'ae': 'ඇ', 'ii': 'ඊ', 'i': 'ඉ', 
    'uu': 'ඌ', 'u': 'උ', 'ee': 'ඒ', 'e': 'එ', 'oo': 'ඕ', 'o': 'ඔ', 
    'au': 'ඖ', 'ui': 'උයි'
  },

  // Vowel signs (Pilli) applied to consonants
  pilli: {
    'aae': 'ෑ', 'aa': 'ා', 'ae': 'ැ', 'ii': 'ී', 'i': 'ි', 
    'uu': 'ූ', 'u': 'ු', 'ee': 'ේ', 'e': 'ෙ', 'oo': 'ෝ', 'o': 'ො', 
    'au': 'ෞ'
  },

  // Consonants
  consonants: {
    'nnd': 'ඳ', 'nng': 'ඟ', 'nndh': 'ඳ', 'nnb': 'ඹ',
    'ch': 'ඡ', 'kh': 'ඛ', 'gh': 'ඝ', 'jh': 'ඣ', 'ph': 'ඵ', 'bh': 'භ',
    'th': 'ත', 'dh': 'ද', 'sh': 'ශ', 'sh': 'ෂ', 'ny': 'ඤ', 'gn': 'ඥ',
    'kn': 'ඤ', 'nd': 'ඳ', 'ng': 'ඟ', 'th': 'ත', 'dh': 'ද',
    'k': 'ක', 'g': 'ග', 'c': 'ච', 'j': 'ජ', 't': 'ට', 'd': 'ඩ', 
    'n': 'න', 'p': 'ප', 'b': 'බ', 'm': 'ම', 'y': 'ය', 'r': 'ර', 
    'l': 'ල', 'w': 'ව', 'v': 'ව', 's': 'ස', 'h': 'හ', 'f': 'ෆ',
    'T': 'ට', 'D': 'ඩ', 'N': 'ණ', 'L': 'ළ', 'S': 'ෂ', 'G': 'ඟ',
    'R': 'ඍ', 'K': 'ඛ', 'J': 'ඣ', 'C': 'ඡ', 'P': 'ඵ', 'B': 'භ'
  },

  // Special combinations
  specials: {
    'Ruu': 'ෲ', 'Ru': 'ෘ', 'luu': 'ෳ', 'lu': 'ෟ',
  },

  /**
   * Transliterate a Singlish string to Sinhala Unicode.
   * @param {string} text 
   * @returns {string}
   */
  transliterate: function(text) {
    if (!text) return '';
    let output = '';
    let i = 0;
    const len = text.length;

    while (i < len) {
      let char = text[i];

      // Handle non-alphabetic characters directly (numbers, spaces, punctuation)
      if (!/[a-zA-Z]/.test(char)) {
        output += char;
        i++;
        continue;
      }

      // 1. Look ahead for special character combinations (like Ru, Ruu)
      let specialMatch = false;
      for (let size of [3, 2]) {
        if (i + size <= len) {
          const substr = text.substring(i, i + size);
          if (this.specials[substr]) {
            // Apply to the previous consonant if exists, or treat as standalone
            if (output.length > 0 && output.endsWith('්')) {
              // replace last hal-lakuna with the special modifier
              output = output.slice(0, -1) + this.specials[substr];
            } else {
              output += this.specials[substr];
            }
            i += size;
            specialMatch = true;
            break;
          }
        }
      }
      if (specialMatch) continue;

      // 2. Identify the longest consonant match starting at index i
      let consonant = '';
      let cSize = 0;
      for (let size of [4, 3, 2, 1]) {
        if (i + size <= len) {
          const substr = text.substring(i, i + size);
          if (this.consonants[substr]) {
            consonant = this.consonants[substr];
            cSize = size;
            break;
          }
        }
      }

      if (consonant) {
        let currentIdx = i + cSize;

        // Check for special consonant modifiers: Yansaya ('y') or Rakaransaya ('r')
        let hasYansaya = false;
        let hasRakaransaya = false;

        if (currentIdx < len) {
          // Check if followed by 'y' and then a vowel (Yansaya: ්‍ය)
          // Exception: standalone 'y' is a consonant
          if (text[currentIdx] === 'y' && currentIdx + 1 < len && /[aeiouAEIOU]/.test(text[currentIdx + 1])) {
            hasYansaya = true;
            currentIdx++;
          }
          // Check if followed by 'r' and then a vowel (Rakaransaya: ්‍ර)
          else if (text[currentIdx] === 'r' && currentIdx + 1 < len && /[aeiouAEIOU]/.test(text[currentIdx + 1]) && text[i] !== 'r') {
            hasRakaransaya = true;
            currentIdx++;
          }
        }

        // Now find if there's a vowel following the consonant (and optional modifier)
        let vowelSign = '';
        let vSize = 0;
        for (let size of [3, 2, 1]) {
          if (currentIdx + size <= len) {
            const substr = text.substring(currentIdx, currentIdx + size);
            // Vowel checks must be case-insensitive to a degree but let's stick to key layouts
            const lowerSub = substr.toLowerCase();
            if (this.pilli[lowerSub] !== undefined) {
              vowelSign = this.pilli[lowerSub];
              vSize = size;
              break;
            }
          }
        }

        // Assemble the syllable
        let syllable = consonant;
        
        if (hasRakaransaya) {
          syllable += '්‍ර';
        }
        if (hasYansaya) {
          syllable += '්‍ය';
        }

        if (vSize > 0) {
          // Followed by a vowel, attach its sign (pilla)
          syllable += vowelSign;
          i = currentIdx + vSize;
        } else {
          // No vowel following, so it has to have a Hal-Lakuna (්)
          // Unless it is the end of the word or next character is a vowel (which means it's a separate syllable start)
          // Wait, if it is not followed by a vowel, it gets a Hal-Lakuna to represent the dead consonant.
          syllable += '්';
          i = currentIdx;
        }
        output += syllable;
      } 
      else {
        // No consonant matched. Check if it's a standalone vowel
        let vowel = '';
        let vSize = 0;
        for (let size of [3, 2, 1]) {
          if (i + size <= len) {
            const substr = text.substring(i, i + size);
            const lowerSub = substr.toLowerCase();
            if (this.vowels[lowerSub]) {
              vowel = this.vowels[lowerSub];
              vSize = size;
              break;
            }
          }
        }

        if (vowel) {
          output += vowel;
          i += vSize;
        } else {
          // Fallback just in case
          output += char;
          i++;
        }
      }
    }

    // Clean up double Hal-Lakuna or edge cases
    output = output.replace(/්්/g, '්');
    output = output.replace(/්අ/g, '');
    output = output.replace(/්ආ/g, 'ා');
    output = output.replace(/්ඇ/g, 'ැ');
    output = output.replace(/්ඈ/g, 'ෑ');
    output = output.replace(/්ඉ/g, 'ි');
    output = output.replace(/්ඊ/g, 'ී');
    output = output.replace(/්උ/g, 'ු');
    output = output.replace(/්ඌ/g, 'ූ');
    output = output.replace(/්එ/g, 'ෙ');
    output = output.replace(/්ඒ/g, 'ේ');
    output = output.replace(/්ඔ/g, 'ො');
    output = output.replace(/්ඕ/g, 'ෝ');
    output = output.replace(/්ඖ/g, 'ෞ');
    
    return output;
  }
};

// Export for browser
if (typeof window !== 'undefined') {
  window.Singlish = Singlish;
}
