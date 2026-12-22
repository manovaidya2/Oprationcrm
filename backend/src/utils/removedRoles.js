// Roles taken out of the system. Their pages, routes and permissions are gone. A login record of such a role that is
// still in the database cannot sign in, is refused with its old token, and is not listed or offered anywhere.
module.exports = ['PaymentCoordinator'];
