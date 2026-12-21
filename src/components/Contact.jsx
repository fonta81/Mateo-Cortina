import githubIcon from '../assets/icon-github.svg'
import linkedinIcon from '../assets/icon-linkedin.svg'

const contacts = [
  {
    label: 'GitHub',
    href: 'https://github.com/fonta81',
    icon: githubIcon,
  },
  {
    label: 'LinkedIn',
    href: 'https://linkedin.com/in/mateocortina/',
    icon: linkedinIcon,
  },
]

export default function Contact() {
  return (
    <section id="contact" className="contact">
      <div className="section-header">
        <h2>Contacto</h2>
      </div>
      <div className="contact-links">
        {contacts.map((item) => (
          <a
            key={item.label}
            href={item.href}
            target="_blank"
            rel="noopener noreferrer"
            className="contact-link"
          >
            <img
              src={item.icon}
              alt={`Icono ${item.label}`}
              className="contact-icon"
              loading="lazy"
            />
            {item.label}
          </a>
        ))}
      </div>
    </section>
  )
}
