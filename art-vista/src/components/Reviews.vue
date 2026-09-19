<template>
  <section ref="sectionEl" class="reviews" @mouseenter="isHovered = true" @mouseleave="isHovered = false">
    <div class="reviews__intro">
      <h2 class="reviews__title">What people are saying</h2>
      <p class="reviews__sub">From the App Store and Google Play.</p>
    </div>

    <!-- Three slots; every few seconds one of them (round-robin) swaps to the next review.
         Cards are absolutely positioned inside a fixed-height slot, so a swap is pure
         opacity/transform on the compositor: no layout, no jank next to the videos. -->
    <div class="reviews__grid" aria-live="off">
      <div v-for="(reviewIndex, slot) in slots" :key="slot" class="reviews__slot">
        <Transition name="card">
          <article :key="reviewIndex" class="review-card">
            <span class="review-card__quote" aria-hidden="true">&ldquo;</span>
            <div class="review-card__stars" aria-label="5 out of 5 stars">&#9733;&#9733;&#9733;&#9733;&#9733;</div>
            <h3 class="review-card__title">{{ reviews[reviewIndex].title }}</h3>
            <p class="review-card__body">{{ reviews[reviewIndex].body }}</p>
            <p class="review-card__author">— {{ reviews[reviewIndex].author }}</p>
          </article>
        </Transition>
      </div>
    </div>
  </section>
</template>

<script setup>
import { ref, watch, onMounted, onBeforeUnmount } from 'vue';

/**
 * Rotating wall of store reviews. Three are visible; every SWAP_MS one slot
 * (round-robin) advances to the next review in a shuffled order, so each card
 * stays ~3×SWAP_MS. Pauses while hovered or off-screen; static when the user
 * prefers reduced motion.
 */
const SWAP_MS = 5000;
const SLOT_COUNT = 3;

const reviews = [
  {
    title: 'Used it at the Rijksmuseum',
    body: "Went to Amsterdam last month and honestly didn't expect much. Recognised almost every painting instantly and gave way more context than the audio guide. Really impressed.",
    author: 'j*******'
  },
  {
    title: 'Pretty accurate',
    body: "tested it on maybe 20 artworks, got all but one right. the one it missed was pretty obscure so ill let it slide. does what it says",
    author: 'r*******'
  },
  {
    title: 'ok this is actually impressive',
    body: "my girlfriend dragged me to a museum and i ended up being the one who didnt want to leave lol. used artvista the whole time",
    author: 'k*******'
  },
  {
    title: 'Simple and it just works',
    body: "Simple, fast, accurate. Museum wifi is always terrible but this still worked fine. 5 stars.",
    author: 'm*******'
  },
  {
    title: '5 stars',
    body: "cant believe this is free. it recognised a caravaggio from a photo i took years ago that i could never identify. actually insane",
    author: 's*******'
  },
  {
    title: 'Waiting for the new features!!',
    body: "Love what's already here. Recommended it to everyone in my art class. Keep it up!",
    author: 'a*******'
  },
  {
    title: 'Finally an app that works',
    body: "Tried a few of these art scanner apps before and they were all terrible. This one actually works. Scanned a Vermeer and it nailed it immediately.",
    author: 'n*******'
  },
  {
    title: 'My kids love it too',
    body: "took my kids to the museum and they were bored until i showed them this. now theyre scanning everything and reading about the artists themselves. did not expect that",
    author: 'l*******'
  },
  {
    title: 'Genuinely surprised',
    body: "Downloaded it on a whim before a trip to Florence. Used it every single day. The context it gives you is actually interesting, not just Wikipedia copy paste.",
    author: 'f*******'
  },
  {
    title: 'Good app',
    body: "does what it promises. clean, no ads, no nonsense. rare these days",
    author: 'b*******'
  },
  {
    title: 'Scanned a piece from 1640!!',
    body: "Was not expecting it to recognise a 17th century Dutch Golden Age painting, but here we are. Genuinely impressive.",
    author: 'e*******'
  },
  {
    title: 'Wish I had this in art school',
    body: "As someone who studied art history this would have saved me so much time. The info it pulls up is actually solid. Using it now whenever I visit anything new.",
    author: 'c*******'
  },
  {
    title: 'Used it in the Prado',
    body: "Spent three hours in Madrid just scanning everything I could find. Handled Spanish Golden Age paintings no problem. Incredible.",
    author: 'h*******'
  },
  {
    title: 'Showed my whole friend group',
    body: "pulled it out at a gallery opening and now five of my friends have downloaded it. we all use it every time we go somewhere",
    author: 'o*******'
  },
  {
    title: 'Better than the official museum app',
    body: "most museums have their own apps and theyre always clunky and slow. this just works. recognised pieces the museums own app couldnt",
    author: 'p*******'
  },
  {
    title: 'Works on sculptures too',
    body: "Didn't think it would work on anything other than paintings but tried it on a Roman bust and it came up straight away. Really impressed.",
    author: 'i*******'
  },
  {
    title: 'Downloaded before Paris',
    body: "Got it the night before the Louvre. Used it nonstop. The Louvre is overwhelming but having this made it so much more manageable.",
    author: 'd*******'
  },
  {
    title: 'Showed my parents',
    body: "my parents are in their 60s and not really tech people but they figured it out in like two minutes. now my mum uses it every time she visits a gallery",
    author: 'g*******'
  },
  {
    title: 'changed how i travel honestly',
    body: "i go slower at museums now. scan more, read more. actually understand whats in front of me for the first time",
    author: 'w*******'
  },
  {
    title: 'Recognised a photo from 3 years ago',
    body: "Had a photo on my phone from a trip to Vienna that I never managed to identify. Scanned it and got the answer in seconds. Three years of wondering, done.",
    author: 't*******'
  },
  {
    title: 'So much better than reading plaques',
    body: "those tiny plaques on the wall never give you enough anyway. this gives you the whole story. way more interesting",
    author: 'v*******'
  },
  {
    title: 'One of my favourite apps',
    body: "Don't say this often but this is one of those apps I actually keep on my phone and use regularly. Really well made.",
    author: 'x*******'
  }
];

const sectionEl = ref(null);
const isHovered = ref(false);
const isVisible = ref(false);
const slots = ref([0, 1, 2]);

// Shuffled visiting order so the wall never starts the same way twice
const order = reviews.map((_, i) => i).sort(() => Math.random() - 0.5);
let cursor = SLOT_COUNT; // next position in `order` to pull from
let slotToSwap = 0;
let timer = 0;
let observer = null;
slots.value = order.slice(0, SLOT_COUNT);

const reduceMotion = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function swap() {
  const next = [...slots.value];
  next[slotToSwap] = order[cursor % order.length];
  cursor++;
  slotToSwap = (slotToSwap + 1) % SLOT_COUNT;
  slots.value = next;
}

function schedule() {
  clearTimeout(timer);
  if (reduceMotion || !isVisible.value || isHovered.value) return;
  timer = setTimeout(() => { swap(); schedule(); }, SWAP_MS);
}

watch([isVisible, isHovered], schedule);

onMounted(() => {
  if ('IntersectionObserver' in window) {
    observer = new IntersectionObserver(([entry]) => { isVisible.value = entry.isIntersecting; }, { threshold: 0.25 });
    observer.observe(sectionEl.value);
  } else {
    isVisible.value = true;
  }
});

onBeforeUnmount(() => {
  clearTimeout(timer);
  if (observer) observer.disconnect();
});
</script>

<style scoped>
.reviews {
  width: 100%;
  max-width: 1180px;
  margin: 0 auto 40px; /* the newsletter (with its hairline divider) follows below */
  padding: 0 8px;
  box-sizing: border-box;
}

.reviews__intro {
  text-align: center;
  margin-bottom: 44px;
}

.reviews__title {
  margin: 0 0 12px;
  color: #fff;
  font-size: 2.6rem;
  font-weight: 600;
  line-height: 1.1;
  letter-spacing: -0.5px;
}

.reviews__sub {
  margin: 0;
  color: rgba(255, 255, 255, 0.6);
  font-size: 1rem;
}

.reviews__grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 20px;
  align-items: start;
}

/* Fixed-height stage for the swapping cards (no layout shift when one leaves) */
.reviews__slot {
  position: relative;
  height: 290px;
}

/* Middle card sits a little higher: a gentle podium rhythm instead of a flat row */
.reviews__slot:nth-child(2) {
  transform: translateY(-22px);
}

.review-card {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 28px 28px 24px;
  box-sizing: border-box;
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 16px;
  overflow: hidden;
  will-change: transform, opacity; /* swaps stay on the compositor */
}

.review-card__quote {
  position: absolute;
  top: -14px;
  right: 18px;
  font-family: Georgia, 'Times New Roman', serif;
  font-size: 7rem;
  line-height: 1;
  color: rgba(255, 255, 255, 0.05);
  pointer-events: none;
  user-select: none;
}

.review-card__stars {
  color: #f5a623;
  font-size: 0.95rem;
  letter-spacing: 2px;
}

.review-card__title {
  margin: 0;
  color: #fff;
  font-size: 1.05rem;
  font-weight: 600;
  line-height: 1.3;
}

.review-card__body {
  margin: 0;
  color: rgba(233, 233, 233, 0.78);
  font-size: 0.98rem;
  line-height: 1.55;
  display: -webkit-box;
  -webkit-line-clamp: 4;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.review-card__author {
  margin: auto 0 0;
  color: rgba(233, 233, 233, 0.35);
  font-size: 0.8rem;
  font-style: italic;
  letter-spacing: 1px;
}

/* Swap: the old card lifts and fades, the new one rises in underneath */
.card-enter-active {
  transition: opacity 0.55s ease, transform 0.7s cubic-bezier(0.22, 1, 0.36, 1);
}

.card-leave-active {
  transition: opacity 0.3s ease, transform 0.35s ease;
}

.card-enter-from {
  opacity: 0;
  transform: translateY(26px) scale(0.98);
}

.card-leave-to {
  opacity: 0;
  transform: translateY(-18px) scale(0.98);
}

@media (prefers-reduced-motion: reduce) {
  .card-enter-active,
  .card-leave-active { transition: none; }
}

@media screen and (max-width: 900px) {
  .reviews__grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .reviews__slot:nth-child(2) {
    transform: none;
  }

  .reviews__slot:nth-child(3) {
    display: none;
  }
}

@media screen and (max-width: 768px) {
  .reviews {
    margin: 0 auto 24px;
  }

  .reviews__intro {
    margin-bottom: 24px;
  }

  .reviews__title {
    font-size: 1.8rem;
  }

  .reviews__grid {
    grid-template-columns: 1fr;
    gap: 14px;
  }

  .reviews__slot {
    height: 230px;
  }

  .review-card {
    padding: 22px;
  }
}
</style>
