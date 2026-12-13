/* Thalawaththage Products Management System - connection settings (Neon).

   Both values are public web addresses (no passwords or secret keys):
     authUrl = Neon > Auth > "Auth URL"            (ends with /neondb/auth)
     apiUrl  = Neon > Data API > "API URL"         (ends with /neondb/rest/v1)

   Access is controlled by the database rules and by each person's login, not by hiding these addresses.
   If you leave them empty, the app asks for both on first start. */
window.TP_CONFIG = {
  authUrl: 'https://ep-snowy-dawn-bi3mjk71.neonauth.c-5.ap-southeast-1.aws.neon.tech/neondb/auth',
  apiUrl: 'https://ep-snowy-dawn-bi3mjk71.apirest.c-5.ap-southeast-1.aws.neon.tech/neondb/rest/v1'
};
