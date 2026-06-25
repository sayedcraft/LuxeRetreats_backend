const express = require('express');
const cors = require('cors');
const { v4: uuidv4 } = require('uuid');
const db = require('./database');

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(express.json());

// API Health Check
app.get('/api/health', (req, res) => {
  res.json({ 
    status: 'OK', 
    databaseMode: db.dbType,
    timestamp: new Date() 
  });
});

// ==========================================
// VILLA ENDPOINTS
// ==========================================

// GET all villas with search, filtering, sorting, pagination
app.get('/api/villas', async (req, res) => {
  try {
    let villas = await db.getVillas();

    const {
      search,
      category,
      priceMin,
      priceMax,
      rating,
      capacity,
      sortBy,
      page = 1,
      limit = 12
    } = req.query;

    // Search by title, location, description
    if (search) {
      const searchLower = search.toLowerCase();
      villas = villas.filter(v =>
        v.title.toLowerCase().includes(searchLower) ||
        v.location.toLowerCase().includes(searchLower) ||
        v.description.toLowerCase().includes(searchLower)
      );
    }

    // Category filter
    if (category && category !== 'All') {
      villas = villas.filter(v => v.category.toLowerCase() === category.toLowerCase());
    }

    // Price range filter
    if (priceMin) {
      villas = villas.filter(v => v.price >= parseFloat(priceMin));
    }
    if (priceMax) {
      villas = villas.filter(v => v.price <= parseFloat(priceMax));
    }

    // Rating filter
    if (rating) {
      villas = villas.filter(v => v.rating >= parseFloat(rating));
    }

    // Capacity filter
    if (capacity) {
      villas = villas.filter(v => v.capacity >= parseInt(capacity));
    }

    // Sorting
    if (sortBy) {
      if (sortBy === 'priceAsc') {
        villas.sort((a, b) => a.price - b.price);
      } else if (sortBy === 'priceDesc') {
        villas.sort((a, b) => b.price - a.price);
      } else if (sortBy === 'ratingDesc') {
        villas.sort((a, b) => b.rating - a.rating);
      }
    }

    // Pagination
    const total = villas.length;
    const startIndex = (parseInt(page) - 1) * parseInt(limit);
    const paginatedVillas = villas.slice(startIndex, startIndex + parseInt(limit));

    res.json({
      villas: paginatedVillas,
      total,
      page: parseInt(page),
      pages: Math.ceil(total / parseInt(limit))
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// GET single villa
app.get('/api/villas/:id', async (req, res) => {
  try {
    const villa = await db.getVillaById(req.params.id);
    if (!villa) {
      return res.status(404).json({ error: 'Villa not found' });
    }

    // Add related villas (same category, excluding self)
    const allVillas = await db.getVillas();
    const related = allVillas
      .filter(v => v.category === villa.category && v.id !== villa.id)
      .slice(0, 3);

    res.json({ villa, related });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// POST create villa (Manager / Admin)
app.post('/api/villas', async (req, res) => {
  try {
    const { title, description, longDescription, price, category, location, capacity, bedrooms, bathrooms, amenities, specifications } = req.body;

    if (!title || !price || !location) {
      return res.status(400).json({ error: 'Title, price, and location are required' });
    }

    const newVilla = {
      id: `villa-${uuidv4().substring(0, 8)}`,
      title,
      description,
      longDescription: longDescription || description,
      price: parseFloat(price),
      rating: 5.0, // Default for new villa
      reviewsCount: 0,
      location,
      images: req.body.images || [
        "https://images.unsplash.com/photo-1564013799919-ab600027ffc6?auto=format&fit=crop&w=800&q=80"
      ],
      category: category || "Modern",
      capacity: parseInt(capacity) || 4,
      bedrooms: parseInt(bedrooms) || 2,
      bathrooms: parseInt(bathrooms) || 2,
      amenities: amenities || ["High-Speed Wi-Fi"],
      specifications: specifications || {
        "Property Size": "200 sqm",
        "Check-In": "14:00",
        "Check-Out": "11:00"
      },
      reviews: []
    };

    const saved = await db.createVilla(newVilla);
    res.status(201).json(saved);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// PUT update villa
app.put('/api/villas/:id', async (req, res) => {
  try {
    const updated = await db.updateVilla(req.params.id, req.body);
    if (!updated) {
      return res.status(404).json({ error: 'Villa not found' });
    }
    res.json(updated);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// DELETE villa
app.delete('/api/villas/:id', async (req, res) => {
  try {
    const success = await db.deleteVilla(req.params.id);
    if (!success) {
      return res.status(404).json({ error: 'Villa not found' });
    }
    res.json({ message: 'Villa deleted successfully' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// ==========================================
// BOOKING ENDPOINTS
// ==========================================

// GET bookings (optionally filtered by user ID or manager's villas)
app.get('/api/bookings', async (req, res) => {
  try {
    const { userId, managerId } = req.query;
    let bookings = await db.getBookings();

    if (userId) {
      bookings = bookings.filter(b => b.userId === userId);
    } else if (managerId) {
      // If manager, get bookings for villas managed by them
      const manager = await db.getUserById(managerId);
      if (manager && manager.managedVillas) {
        bookings = bookings.filter(b => manager.managedVillas.includes(b.villaId));
      } else {
        bookings = [];
      }
    }

    // Hydrate bookings with villa image
    const allVillas = await db.getVillas();
    bookings = bookings.map(b => {
      const villa = allVillas.find(v => v.id === b.villaId);
      return {
        ...b,
        villaImage: villa ? villa.images[0] : null,
        location: villa ? villa.location : ''
      };
    });

    res.json(bookings);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// POST create booking
app.post('/api/bookings', async (req, res) => {
  try {
    const { userId, userName, villaId, checkIn, checkOut, guests } = req.body;

    if (!userId || !villaId || !checkIn || !checkOut || !guests) {
      return res.status(400).json({ error: 'Missing required booking parameters' });
    }

    const villa = await db.getVillaById(villaId);
    if (!villa) {
      return res.status(404).json({ error: 'Villa not found' });
    }

    // Calculate total nights & price
    const start = new Date(checkIn);
    const end = new Date(checkOut);
    const nights = Math.ceil((end - start) / (1000 * 60 * 60 * 24));
    if (nights <= 0) {
      return res.status(400).json({ error: 'Checkout must be after checkin' });
    }

    const totalPrice = villa.price * nights;

    const newBooking = {
      id: `book-${uuidv4().substring(0, 8)}`,
      userId,
      userName: userName || 'Guest User',
      villaId,
      villaTitle: villa.title,
      checkIn,
      checkOut,
      guests: parseInt(guests),
      totalPrice,
      status: 'Pending',
      createdAt: new Date().toISOString().split('T')[0]
    };

    const saved = await db.createBooking(newBooking);
    res.status(201).json(saved);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// PATCH update booking status (Manager / Admin)
app.patch('/api/bookings/:id', async (req, res) => {
  try {
    const { status } = req.body;
    const booking = await db.updateBookingStatus(req.params.id, status);

    if (!booking) {
      return res.status(404).json({ error: 'Booking not found' });
    }

    res.json(booking);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// ==========================================
// USER ENDPOINTS
// ==========================================

// GET single user
app.get('/api/users/:id', async (req, res) => {
  try {
    const user = await db.getUserById(req.params.id);
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }
    res.json(user);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// PUT update user profile / preferences
app.put('/api/users/:id', async (req, res) => {
  try {
    const existing = await db.getUserById(req.params.id);
    if (!existing) {
      return res.status(404).json({ error: 'User not found' });
    }

    const updated = await db.updateUser(req.params.id, {
      ...req.body,
      role: existing.role // Prevent role changes from profile path
    });
    
    res.json(updated);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// GET users (Admin only)
app.get('/api/users', async (req, res) => {
  try {
    const users = await db.getUsers();
    res.json(users);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// PATCH change user role (Admin only)
app.patch('/api/users/:id/role', async (req, res) => {
  try {
    const { role } = req.body;
    if (!['User', 'Manager', 'Admin'].includes(role)) {
      return res.status(400).json({ error: 'Invalid role' });
    }

    const updated = await db.updateUser(req.params.id, { role });
    if (!updated) {
      return res.status(404).json({ error: 'User not found' });
    }
    res.json(updated);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// GET Blogs
app.get('/api/blogs', async (req, res) => {
  try {
    const blogs = await db.getBlogs();
    res.json(blogs);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// ==========================================
// AI FEATURES ENDPOINTS
// ==========================================

// 1. AI Chat Assistant (Context-Aware)
app.post('/api/ai/chat', async (req, res) => {
  try {
    const allVillas = await db.getVillas();
    const { messages } = req.body;

    if (!messages || !Array.isArray(messages)) {
      return res.status(400).json({ error: 'Messages array is required' });
    }

    const userQuery = messages[messages.length - 1].content.toLowerCase();

    // Find relevant villas based on simple semantic keywords
    let matchingVillas = [];
    
    if (userQuery.includes('bali') || userQuery.includes('uluwatu') || userQuery.includes('indonesia') || userQuery.includes('tropical')) {
      matchingVillas.push(allVillas.find(v => v.id === 'villa-1'));
    }
    if (userQuery.includes('italy') || userQuery.includes('amalfi') || userQuery.includes('positano') || userQuery.includes('lemon')) {
      matchingVillas.push(allVillas.find(v => v.id === 'villa-2'));
    }
    if (userQuery.includes('greece') || userQuery.includes('santorini') || userQuery.includes('oia') || userQuery.includes('caldera')) {
      matchingVillas.push(allVillas.find(v => v.id === 'villa-3'));
    }
    if (userQuery.includes('japan') || userQuery.includes('kyoto') || userQuery.includes('onsen') || userQuery.includes('zen')) {
      matchingVillas.push(allVillas.find(v => v.id === 'villa-4'));
    }
    if (userQuery.includes('aspen') || userQuery.includes('usa') || userQuery.includes('colorado') || userQuery.includes('ski')) {
      matchingVillas.push(allVillas.find(v => v.id === 'villa-5'));
    }
    if (userQuery.includes('maldives') || userQuery.includes('water') || userQuery.includes('slide') || userQuery.includes('ocean')) {
      matchingVillas.push(allVillas.find(v => v.id === 'villa-6'));
    }
    if (userQuery.includes('swiss') || userQuery.includes('switzerland') || userQuery.includes('zermatt') || userQuery.includes('matterhorn')) {
      matchingVillas.push(allVillas.find(v => v.id === 'villa-7'));
    }
    if (userQuery.includes('ibiza') || userQuery.includes('spain') || userQuery.includes('boho') || userQuery.includes('yoga')) {
      matchingVillas.push(allVillas.find(v => v.id === 'villa-8'));
    }

    // Filter out any undefined elements
    matchingVillas = matchingVillas.filter(Boolean);

    // If no specific villa matched, search by category keywords
    if (matchingVillas.length === 0) {
      if (userQuery.includes('beach') || userQuery.includes('coast') || userQuery.includes('sea')) {
        matchingVillas = allVillas.filter(v => v.category === 'Beachfront').slice(0, 2);
      } else if (userQuery.includes('mountain') || userQuery.includes('snow') || userQuery.includes('cold')) {
        matchingVillas = allVillas.filter(v => v.category === 'Mountain').slice(0, 2);
      } else if (userQuery.includes('historic') || userQuery.includes('traditional') || userQuery.includes('old')) {
        matchingVillas = allVillas.filter(v => v.category === 'Historic').slice(0, 2);
      } else if (userQuery.includes('modern') || userQuery.includes('minimal')) {
        matchingVillas = allVillas.filter(v => v.category === 'Modern').slice(0, 2);
      }
    }

    // Build the AI text response based on parsed intent
    let reply = "";
    if (matchingVillas.length > 0) {
      const listStr = matchingVillas.map(v => `**${v.title}** in *${v.location}* ($${v.price}/night, Rating: ${v.rating} ⭐)`).join('\n- ');
      reply = `I found some perfect luxury recommendations that match your request:\n\n- ${listStr}\n\nThese properties feature exceptional customer ratings and luxury amenities. Would you like me to check their availability for specific dates, or would you like to know more details about their premium services?`;
    } else {
      // Standard conversational replies
      if (userQuery.includes('hello') || userQuery.includes('hi ') || userQuery.includes('hey')) {
        reply = "Welcome to LuxeRetreats AI Concierge! 🌟 I can help you find the perfect villa, recommend top spots in Bali, Italy, or Greece, and answer questions about amenities, pricing, or locations. What kind of getaway are you dreaming of today?";
      } else if (userQuery.includes('price') || userQuery.includes('cost') || userQuery.includes('budget')) {
        reply = "Our luxury stays range from $850/night for our gorgeous Boho Finca in Ibiza up to $2,400/night for the design-award Zermatt Obsidian Chalet in Switzerland. Let me know your budget cap, and I'll match you with the absolute best options!";
      } else if (userQuery.includes('amenity') || userQuery.includes('pool') || userQuery.includes('chef') || userQuery.includes('wifi')) {
        reply = "All of our featured retreats include high-speed Wi-Fi, premium luxury linens, and concierge service. Many also offer exclusive features like private infinity pools (Uluwatu, Maldives), personal tea master chefs (Kyoto Ryokan), private sea access (Amalfi Coast), and ski-in/ski-out access (Aspen Chalet). Tell me which luxury comforts you prioritize!";
      } else {
        reply = "That sounds like a beautiful plan! LuxeRetreats offers curated stays globally, including absolute beachfront overwater villas, mountain ski chalets, and historic properties. Could you specify your preferred region (e.g., Europe, Asia, USA) or the type of experience you are looking for?";
      }
    }

    res.json({
      role: "assistant",
      content: reply,
      suggestedVillas: matchingVillas.map(v => ({ id: v.id, title: v.title, image: v.images[0], price: v.price }))
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 2. AI Smart Recommendations & Custom Matching
app.post('/api/ai/recommendations', async (req, res) => {
  try {
    const allVillas = await db.getVillas();
    const { preferences, maxBudget, travelers } = req.body;

    let scoreVillas = allVillas.map(villa => {
      let score = 100;
      let matchReasons = [];

      // Category matching (50 points)
      if (preferences && preferences.length > 0) {
        const categoryMatch = preferences.some(p => villa.category.toLowerCase() === p.toLowerCase());
        if (categoryMatch) {
          score += 50;
          matchReasons.push(`Matches preferred theme: ${villa.category}`);
        }
      }

      // Budget check
      if (maxBudget) {
        const budgetDiff = maxBudget - villa.price;
        if (budgetDiff < 0) {
          score -= 100; // Penalize over budget
        } else {
          score += Math.min(20, Math.floor(budgetDiff / 100)); // Prefer under budget options
          matchReasons.push(`Fits comfortably under budget of $${maxBudget} ($${villa.price}/night)`);
        }
      }

      // Capacity matching
      if (travelers) {
        if (villa.capacity < parseInt(travelers)) {
          score -= 200; // Disqualify if too small
        } else {
          score += 15;
          matchReasons.push(`Accommodates your group of ${travelers} (Capacity: ${villa.capacity})`);
        }
      }

      // High rating boost
      if (villa.rating >= 4.9) {
        score += 25;
        matchReasons.push(`Highly rated luxury status (${villa.rating}⭐)`);
      }

      return { villa, score, matchReasons };
    });

    // Filter out disqualified and sort by score
    const recommendations = scoreVillas
      .filter(item => item.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 3);

    // Generate a mock AI rationale string
    const recommendedVillasStr = recommendations.map(r => r.villa.title).join(', ');
    const rationale = `Based on your request for a getaway accommodating ${travelers || 2} guest(s) with a nightly budget under $${maxBudget || 2000}, our AI model highlighted ${recommendedVillasStr}. These properties align with your preferences and feature premium amenities like private hosts, stunning views, and top-tier guest feedback.`;

    res.json({
      rationale,
      recommendations: recommendations.map(r => ({
        ...r.villa,
        aiMatchPercentage: Math.min(100, Math.max(50, r.score - 50)),
        aiMatchReasons: r.matchReasons
      }))
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 3. AI Marketing Description Generator (For Managers)
app.post('/api/ai/generate-description', (req, res) => {
  const { title, location, category, amenities, tone = 'luxurious' } = req.body;

  if (!title || !location || !category) {
    return res.status(400).json({ error: 'Title, location, and category are required' });
  }

  const amenityStr = amenities && amenities.length > 0 
    ? `featuring premium comforts such as ${amenities.join(', ')}`
    : 'offering state-of-the-art luxury and private amenities';

  let generatedText = "";
  if (tone === 'poetic') {
    generatedText = `Introducing "${title}" in the breathtaking paradise of ${location}. An architect's ode to ${category} living, this sanctuary whispers stories of beauty and tranquility. Wander along its corridors, step into spaces designed to blend with the landscape, and let time stand still. Fully complete ${amenityStr}, this address is not just a destination—it is a spiritual retreat for the soul.`;
  } else if (tone === 'modern') {
    generatedText = `Smart. Minimal. Striking. "${title}" sets a new standard for modern architectural design in ${location}. Designed with clean geometries and glass facades, this ${category} estate emphasizes light, flow, and raw material honesty. With high-end specs and loaded with ${amenityStr}, it's the ultimate basecamp for discerning modern travelers seeking sophistication.`;
  } else {
    // Default Luxurious
    generatedText = `Welcome to the epitome of high-end living. Nestled in the exclusive enclave of ${location}, "${title}" stands as an exquisite example of elite ${category} architecture. Every detail of this estate has been meticulously crafted to offer an unforgettable vacation experience. Complete ${amenityStr}, guests will experience absolute comfort, complete privacy, and five-star luxury services.`;
  }

  res.json({ generatedText });
});

// Start the server
app.listen(PORT, () => {
  console.log(`LuxeRetreats Backend API running on port ${PORT}`);
});
