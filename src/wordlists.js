/**
 * Small word lists for spotting text left in the wrong language.
 * Words that are also valid in the other language (e.g. "a", "on", "an", "or", "me",
 * "total", "active", "maintenance") are left out on purpose so they never cause a false alarm.
 */

export const STOPWORDS = {
  en: new Set(
    `the and your you with for this that are is was were will have has had from please our any can here
    there more about be it its then when which what how my been into than these those they their them
    would should could must may just only also now get his her she he who why where each other some such
    not no yes to of in at by up out so we us don't can't won't isn't doesn't didn't you're it's let's
    all been being does did done going want need using used`
      .split(/\s+/)
      .filter(Boolean),
  ),
  fr: new Set(
    `le la les des du de un une et ou pour avec vous votre vos nous notre nos est sont dans sur par pas ne
    qui que ce cette ces au aux en il elle ils elles été être avoir plus mais tout tous toutes très sans
    leur leurs son sa ses mon ma mes ton je tu y à où comme après avant aussi fait peut doit l d qu j n c
    cet était sera ont avez êtes pouvez déjà encore votre`
      .split(/\s+/)
      .filter(Boolean),
  ),
};

/** Common English interface words with no identical French spelling. */
export const UI_WORDS = {
  en: new Set(
    `dashboard settings save cancel delete edit search submit next previous back close loading home
    profile logout login log sign signup signin password email name status amount pending paid unpaid
    overdue view add remove update create upload download hide select yes no confirm required
    optional account accounts user users properties property tenant tenants lease leases bill bills
    payment payments subscription subscriptions features feature pricing about privacy policy
    terms help learn more start trial today tomorrow yesterday month months week weeks year years day
    days hours seconds error success warning retry refresh open closed new overview activity
    monthly yearly annual owner owners rent upcoming history details summary
    invoice invoices receipt receipts calendar upgrade downgrade renew renewal expired approve
    approved reject rejected request requests building buildings units amenities amenity booking
    bookings welcome hello thanks thank get started read now all none other others
    monday tuesday wednesday thursday friday saturday sunday january february april june july august
    september october november december enter choose click find manage track send pay go see try make
    keep invite book schedule forgot reset first last phone address city country company`
      .split(/\s+/)
      .filter(Boolean),
  ),
  fr: new Set(
    `tableau bord paramètres enregistrer annuler supprimer modifier rechercher envoyer suivant précédent
    retour fermer chargement accueil profil déconnexion connexion mot passe courriel montant attente
    payé impayé afficher ajouter retirer mettre jour créer téléverser télécharger masquer sélectionner
    oui non confirmer requis facultatif compte comptes utilisateur utilisateurs propriétés propriété
    locataire locataires bail baux facture factures paiement paiements abonnement abonnements forfait
    forfaits aujourd'hui demain hier mois semaine semaines année années jour jours heures erreur
    lundi mardi mercredi jeudi vendredi samedi dimanche janvier février avril mai juin juillet août
    septembre octobre novembre décembre`
      .split(/\s+/)
      .filter(Boolean),
  ),
};
