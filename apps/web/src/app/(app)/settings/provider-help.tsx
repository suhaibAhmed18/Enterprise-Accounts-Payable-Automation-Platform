import type { ReactNode } from 'react';
import { CopyLine } from '@/parts/copy-line';
import type { Addresses, Service } from './providers';
import s from './providers.module.css';

const Steps = ({ children }: { children: ReactNode }) => <ol className={s.steps}>{children}</ol>;

/** What to do at the provider, in the order in which their pages ask for it. */
export function ProviderHelp({ service, at }: { service: Service; at: Addresses }) {
  if (service === 'entra')
    return (
      <Steps>
        <li>
          <p>
            Open <b>entra.microsoft.com</b> and choose <b>Entra ID</b>, <b>App registrations</b>, then <b>New registration</b>. Call it Apex AP, and let in only accounts of this organizational directory (single tenant).
          </p>
        </li>
        <li>
          <p>
            For the redirect URI, choose <b>Web</b> and paste this address:
          </p>
          <CopyLine label="Redirect address" value={at.redirect} />
        </li>
        <li>
          <p>
            The overview of the new app shows the <b>Application (client) ID</b> and the <b>Directory (tenant) ID</b>. Copy both into the fields here.
          </p>
        </li>
        <li>
          <p>
            Under <b>Certificates &amp; secrets</b>, add a client secret and copy its <b>Value</b>, not its ID. Write down when it expires: a new one has to be here before that day, or nobody can sign in this way.
          </p>
        </li>
        <li>
          <p>
            Under <b>Token configuration</b>, choose <b>Add optional claim</b>, then <b>ID</b>, and tick <b>acct</b> and <b>auth_time</b>. They tell members from guests, and say when somebody last signed in.
          </p>
        </li>
        <li>
          <p>
            Apex AP compares the sign-in name with the email address here. If the two differ in your company, also add the claim <b>email</b>, and <b>xms_edov</b> in the manifest of the app. Without the second one, Microsoft does not vouch for an address.
          </p>
        </li>
      </Steps>
    );
  if (service === 'openid')
    return (
      <Steps>
        <li>
          <p>At your provider, for example Okta, Google Workspace, Auth0 or Keycloak, add a web application that uses OpenID Connect with the authorization code flow.</p>
        </li>
        <li>
          <p>Allow this redirect address:</p>
          <CopyLine label="Redirect address" value={at.redirect} />
        </li>
        <li>
          <p>
            Allow the scopes <b>openid</b>, <b>profile</b> and <b>email</b>. The provider has to send <b>email_verified</b>, or nobody can be connected.
          </p>
        </li>
        <li>
          <p>Copy the issuer address, the client ID and the client secret into the fields here. The issuer is the address before /.well-known/openid-configuration.</p>
        </li>
      </Steps>
    );
  return (
    <Steps>
      <li>
        <p>
          At your provider, add an application for SAML 2.0. In Microsoft Entra that is <b>Enterprise applications</b>, <b>New application</b>, <b>Create your own application</b>, then <b>Single sign-on</b> and <b>SAML</b>.
        </p>
      </li>
      <li>
        <p>Tell it who we are. Some providers read both values from the first address by themselves.</p>
        <CopyLine label="Identifier (entity ID) and metadata address" value={at.metadata} />
        <CopyLine label="Reply address (assertion consumer service)" value={at.answer} />
      </li>
      <li>
        <p>
          Let it sign the <b>assertion</b> with SHA-256 and leave encryption of the token off. For the name ID, choose a value that stays the same for as long as somebody works for you. An address can move on to the next person.
        </p>
      </li>
      <li>
        <p>
          Let it send the email address as an attribute called <b>email</b>. Microsoft Entra sends everything that is needed without further settings.
        </p>
      </li>
      <li>
        <p>
          Copy the entity ID of the provider, its sign-in address and its signing certificate (Base64) into the fields here. When it gets a new certificate, paste that one below the old one in time, and take the old one out later.
        </p>
      </li>
    </Steps>
  );
}
