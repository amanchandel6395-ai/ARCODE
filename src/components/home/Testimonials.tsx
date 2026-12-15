import { Star, Quote } from 'lucide-react';

const testimonials = [
  {
    name: 'Sarah Chen',
    role: 'Product Manager, TechVista',
    avatar: 'SC',
    content: 'Zuit Ar Studio transformed our product marketing. Customers can now visualize furniture in their rooms before buying. Our conversion rate increased by 34%.',
    rating: 5,
    color: 'bg-primary-100 text-primary-700',
  },
  {
    name: 'Marcus Rodriguez',
    role: 'Museum Director',
    avatar: 'MR',
    content: 'We added AR codes next to every exhibit. Visitors can see artifacts come alive with 3D animations and historical context. Engagement time doubled.',
    rating: 5,
    color: 'bg-purple-100 text-purple-700',
  },
  {
    name: 'Emily Watson',
    role: 'Marketing Lead, BrandCo',
    avatar: 'EW',
    content: 'The analytics dashboard is incredible. We can track exactly how our AR campaigns perform across different regions and optimize in real-time.',
    rating: 5,
    color: 'bg-accent-100 text-accent-700',
  },
  {
    name: 'James Park',
    role: 'CTO, EdTech Startup',
    avatar: 'JP',
    content: 'Integration was seamless with the API. We embedded AR experiences into our education app within a week. Students love the interactive 3D models.',
    rating: 5,
    color: 'bg-orange-100 text-orange-700',
  },
  {
    name: 'Lisa Thompson',
    role: 'Real Estate Agent',
    avatar: 'LT',
    content: 'I put AR QR codes on all my property listings. Buyers can preview homes in 3D before visiting. It saves time and closes deals faster.',
    rating: 5,
    color: 'bg-rose-100 text-rose-700',
  },
  {
    name: 'David Kim',
    role: 'Package Designer',
    avatar: 'DK',
    content: 'AR codes on product packaging create amazing unboxing experiences. Our client brands see 5x more social media shares with AR-enabled packaging.',
    rating: 5,
    color: 'bg-cyan-100 text-cyan-700',
  },
];

export default function Testimonials() {
  return (
    <section className="section-padding bg-dark-50">
      <div className="container-custom">
        <div className="text-center max-w-3xl mx-auto mb-16">
          <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-orange-50 border border-orange-100 mb-4">
            <span className="text-sm font-medium text-orange-700">Testimonials</span>
          </div>
          <h2 className="text-3xl sm:text-4xl lg:text-5xl font-bold text-dark-900 mb-4">
            Loved by Businesses Worldwide
          </h2>
          <p className="text-lg text-dark-500">
            See how companies and creators use Zuit Ar Studio to transform their experiences.
          </p>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {testimonials.map((testimonial, i) => (
            <div key={i} className="card p-6">
              <div className="flex items-center gap-1 mb-4">
                {[...Array(testimonial.rating)].map((_, j) => (
                  <Star key={j} className="w-4 h-4 fill-amber-400 text-amber-400" />
                ))}
              </div>
              <div className="relative mb-4">
                <Quote className="absolute -top-1 -left-1 w-6 h-6 text-dark-100" />
                <p className="text-sm text-dark-600 leading-relaxed pl-6">
                  {testimonial.content}
                </p>
              </div>
              <div className="flex items-center gap-3 pt-4 border-t border-dark-100">
                <div className={`w-10 h-10 rounded-full flex items-center justify-center text-sm font-semibold ${testimonial.color}`}>
                  {testimonial.avatar}
                </div>
                <div>
                  <div className="text-sm font-semibold text-dark-900">{testimonial.name}</div>
                  <div className="text-xs text-dark-500">{testimonial.role}</div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
