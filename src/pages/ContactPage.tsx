import React, { useState } from 'react';
import { useHydrated } from '@tanstack/react-router';
import { motion } from 'framer-motion';
import { Mail, Phone, MapPin, Clock, Send } from 'lucide-react';

import { submitEnquiry } from '../server/enquiries';
import PageHeader from '../components/ui/PageHeader';
import { useLanguage } from '../contexts/LanguageContext';

interface FormData {
  name: string;
  email: string;
  phone: string;
  subject: string;
  message: string;
}

const ContactPage = ({ productId }: { productId?: string }) => {
  const { t, language, setting } = useLanguage();
  const hydrated = useHydrated();
  const [formData, setFormData] = useState<FormData>({
    name: '',
    email: '',
    phone: '',
    subject: '',
    message: '',
  });

  const [formStatus, setFormStatus] = useState<{ success?: string; error?: string }>({});


  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    setFormData(prevState => ({
      ...prevState,
      [name]: value
    }));
  };

  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fields = new FormData(e.currentTarget);
    setSubmitting(true);
    setFormStatus({});
    try {
      const result = await submitEnquiry({ data: {
        ...formData,
        productId,
        country: String(fields.get('country') ?? ''),
        website: String(fields.get('website') ?? ''),
      } });
      if (!result.accepted) throw new Error('Enquiry rejected');
      setFormStatus({ success: language === 'ja' ? 'お問い合わせを受け付けました。' : 'Your enquiry was received.' });
      setFormData({ name: '', email: '', phone: '', subject: '', message: '' });
    } catch {
      setFormStatus({ error: language === 'ja' ? '送信できませんでした。時間をおいて再試行するか、直接ご連絡ください。' : 'We could not receive your enquiry. Try again later or contact us directly.' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.3 }}
    >
      <PageHeader
        title={t('contact.title')}
        subtitle={t('contact.subtitle')}

      />

      {/* Contact Information Section */}
      <section className="py-16 bg-white">
        <div className="container-custom">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            {/* Contact Information */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5 }}
              className="lg:col-span-1"
            >
              <h2 className="text-2xl font-display font-bold mb-6 uppercase">{t('contact.getInTouch')}</h2>

              <div className="space-y-6">
                <div className="flex items-start">
                  <div className="flex-shrink-0 flex items-center justify-center w-12 h-12 rounded-full bg-primary-100 mr-4">
                    <MapPin className="w-6 h-6 text-primary-800" />
                  </div>
                  <div>
                    <h3 className="text-lg font-medium text-primary-900 mb-1">{t('contact.officeAddress')}</h3>
                    <p className="text-secondary-700">
                      {setting('address')}
                    </p>
                  </div>
                </div>

                <div className="flex items-start">
                  <div className="flex-shrink-0 flex items-center justify-center w-12 h-12 rounded-full bg-primary-100 mr-4">
                    <Phone className="w-6 h-6 text-primary-800" />
                  </div>
                  <div>
                    <h3 className="text-lg font-medium text-primary-900 mb-1">{t('contact.phoneNumber')}</h3>
                    <p className="text-secondary-700">
                      <a href={'tel:' + setting('phone').replace(/[^+\d]/g, '')} className="hover:text-primary-800 transition-colors">
                        {setting('phone')}
                      </a>
                    </p>
                  </div>
                </div>

                <div className="flex items-start">
                  <div className="flex-shrink-0 flex items-center justify-center w-12 h-12 rounded-full bg-primary-100 mr-4">
                    <Mail className="w-6 h-6 text-primary-800" />
                  </div>
                  <div>
                    <h3 className="text-lg font-medium text-primary-900 mb-1">{t('contact.emailAddress')}</h3>
                    <p className="text-secondary-700">
                      <a href={'mailto:' + setting('email')} className="hover:text-primary-800 transition-colors">
                        {setting('email')}
                      </a>
                    </p>
                  </div>
                </div>

                <div className="flex items-start">
                  <div className="flex-shrink-0 flex items-center justify-center w-12 h-12 rounded-full bg-primary-100 mr-4">
                    <Clock className="w-6 h-6 text-primary-800" />
                  </div>
                  <div>
                    <h3 className="text-lg font-medium text-primary-900 mb-1">{t('contact.businessHours')}</h3>
                    <p className="text-secondary-700">
                      <span className="whitespace-pre-line">{setting('hours')}</span>
                    </p>
                  </div>
                </div>
              </div>
            </motion.div>

            {/* Contact Form */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.2 }}
              className="lg:col-span-2"
            >
              <div className="bg-gray-50 rounded-lg p-8">
                <h2 className="text-2xl font-display font-bold mb-6 uppercase">{t('contact.contactForm')}</h2>

                {formStatus.success && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    className="bg-success-100 border border-success-300 text-success-700 px-4 py-3 rounded mb-6"
                  >
                    <p>{formStatus.success}</p>
                  </motion.div>
                )}

                {formStatus.error && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    className="bg-error-100 border border-error-300 text-error-700 px-4 py-3 rounded mb-6"
                  >
                    <p>{formStatus.error}</p>
                  </motion.div>
                )}

                <p className="text-sm text-secondary-700 mb-6">{language === 'ja' ? '会社へのお問い合わせを送信できます。' : 'Send your enquiry to our team.'}</p>
                <form onSubmit={handleSubmit}>
                  {productId && <p className="mb-3 text-sm">{language === 'ja' ? '商品番号' : 'Product reference'} {productId}</p>}
                  <div hidden><input type="text" name="website" tabIndex={-1} autoComplete="off" /></div>
                  <label className="mb-4 block">
                    {language === 'ja' ? '国・地域（任意）' : 'Country or region (optional)'}
                    <input name="country" maxLength={80} autoComplete="country-name" className="mt-1 block w-full rounded border border-gray-300 p-2" />
                  </label>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
                    <div>
                      <label htmlFor="name" className="block text-sm font-medium text-secondary-700 mb-1">
                        {t('contact.name')} *
                      </label>
                      <input
                        type="text"
                        id="name"
                        name="name"
                        value={formData.name}
                        onChange={handleChange}
                        required
                        className="w-full px-4 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
                      />
                    </div>

                    <div>
                      <label htmlFor="email" className="block text-sm font-medium text-secondary-700 mb-1">
                        {t('contact.email')} *
                      </label>
                      <input
                        type="email"
                        id="email"
                        name="email"
                        value={formData.email}
                        onChange={handleChange}
                        required
                        className="w-full px-4 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
                      />
                    </div>

                    <div>
                      <label htmlFor="phone" className="block text-sm font-medium text-secondary-700 mb-1">
                        {t('contact.phone')}
                      </label>
                      <input
                        type="tel"
                        id="phone"
                        name="phone"
                        value={formData.phone}
                        onChange={handleChange}
                        className="w-full px-4 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
                      />
                    </div>

                    <div>
                      <label htmlFor="subject" className="block text-sm font-medium text-secondary-700 mb-1">
                        {language === 'ja' ? '件名' : 'Subject'} *
                      </label>
                      <select
                        id="subject"
                        name="subject"
                        value={formData.subject}
                        onChange={handleChange}
                        required
                        className="w-full px-4 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
                      >
                        <option value="">{language === 'ja' ? '件名を選択してください' : 'Select a subject'}</option>
                        <option value="General Inquiry">{language === 'ja' ? '一般のお問い合わせ' : 'General Inquiry'}</option>
                        <option value="Vehicle Information">{language === 'ja' ? '車両について' : 'Vehicle Information'}</option>
                        <option value="Construction Equipment">{language === 'ja' ? '建設機械について' : 'Construction Equipment'}</option>
                        <option value="Spare Parts">{language === 'ja' ? '部品について' : 'Spare Parts'}</option>
                        <option value="Export Inquiry">{language === 'ja' ? '輸出について' : 'Export Inquiry'}</option>
                      </select>
                    </div>
                  </div>

                  <div className="mb-6">
                    <label htmlFor="message" className="block text-sm font-medium text-secondary-700 mb-1">
                      {t('contact.message')} *
                    </label>
                    <textarea
                      id="message"
                      name="message"
                      value={formData.message}
                      onChange={handleChange}
                      required
                      rows={6}
                      className="w-full px-4 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
                    ></textarea>
                  </div>

                  <div>
                    <button
                      type="submit" disabled={!hydrated || submitting}
                      className="flex items-center justify-center w-full md:w-auto px-6 py-3 bg-primary-800 text-white rounded-md font-medium hover:bg-primary-700"
                    >
                      <Send className="w-5 h-5 mr-2" />
                      {t('contact.submit')}
                    </button>
                  </div>
                </form>
              </div>
            </motion.div>
          </div>
        </div>
      </section>


    </motion.div>
  );
};

export default ContactPage;