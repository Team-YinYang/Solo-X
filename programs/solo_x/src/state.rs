//! SOLO-X currency state and account constraints (issue #4).
//! This module declares accounts and validation helpers only. It does not
//! implement instructions that move or mint tokens.

use anchor_lang::prelude::*;
use anchor_spl::token::{Mint, Token, TokenAccount};

pub const CURRENCY_STATE_VERSION: u8 = 2;
pub const CURRENCY_DECIMALS: u8 = 6;
pub const MAX_CURRENCY_NAME_BYTES: usize = 32;
pub const MAX_CURRENCY_SYMBOL_BYTES: usize = 10;
pub const MAX_METADATA_URI_BYTES: usize = 200;
pub const CURRENCY_SEED: &[u8] = b"currency";
pub const VAULT_SEED: &[u8] = b"vault";
pub const AUTHORITY_SEED: &[u8] = b"authority";

/// Official test-USDC mint on Solana devnet. Local validators clone this account
/// for integration testing; production collateral configuration is out of scope.
pub const DEVNET_TEST_USDC_MINT: Pubkey = Pubkey::new_from_array([
    59, 68, 44, 179, 145, 33, 87, 241, 58, 147, 61, 1, 52, 40, 45, 3, 43, 95, 254, 205, 1, 162,
    219, 241, 183, 121, 6, 8, 223, 0, 46, 167,
]);

pub fn is_supported_collateral_mint(mint: &Pubkey) -> bool {
    *mint == DEVNET_TEST_USDC_MINT
}

/// Immutable MVP collateral policy. The typed Anchor Token program also
/// enforces the canonical SPL Token program at every instruction boundary.
pub fn validate_collateral(mint: &Pubkey, decimals: u8, token_program: &Pubkey) -> Result<()> {
    require!(
        is_supported_collateral_mint(mint),
        CurrencyError::UnsupportedCollateralMint
    );
    require_eq!(decimals, CURRENCY_DECIMALS, CurrencyError::InvalidDecimals);
    require_keys_eq!(
        *token_program,
        anchor_spl::token::ID,
        CurrencyError::InvalidTokenProgram
    );
    Ok(())
}

/// Validate the issuer-defined identity stored in every currency account.
/// The mint address remains the canonical identity; these fields provide a
/// human-readable name without trusting browser-local placeholder metadata.
pub fn validate_currency_metadata(name: &str, symbol: &str, metadata_uri: &str) -> Result<()> {
    require!(
        !name.is_empty()
            && name.trim() == name
            && name.len() <= MAX_CURRENCY_NAME_BYTES
            && !name.chars().any(char::is_control),
        CurrencyError::InvalidName
    );
    require!(
        !symbol.is_empty()
            && symbol.len() <= MAX_CURRENCY_SYMBOL_BYTES
            && symbol
                .bytes()
                .all(|byte| byte.is_ascii_uppercase() || byte.is_ascii_digit()),
        CurrencyError::InvalidSymbol
    );
    require!(
        metadata_uri.len() <= MAX_METADATA_URI_BYTES
            && (metadata_uri.is_empty() || metadata_uri.starts_with("https://")),
        CurrencyError::InvalidMetadataUri
    );
    Ok(())
}

/// PDA: ["currency", issued_mint]. No issuer-supplied authority.
#[account]
#[derive(InitSpace)]
pub struct CurrencyState {
    pub version: u8,
    /// Informational issuer identity; cannot mint or withdraw.
    pub creator: Pubkey,
    /// Six-decimal SPL Token currency mint.
    pub issued_mint: Pubkey,
    /// Configured six-decimal collateral mint (test USDC for MVP).
    pub collateral_mint: Pubkey,
    /// Isolated PDA token account: ["vault", currency_state].
    pub collateral_vault: Pubkey,
    /// Per-currency mint/vault authority: ["authority", currency_state].
    pub authority: Pubkey,
    pub state_bump: u8,
    pub vault_bump: u8,
    pub authority_bump: u8,
    /// Issuer-defined, on-chain display name. Mint address remains canonical.
    #[max_len(32)]
    pub name: String,
    /// Uppercase alphanumeric ticker chosen by the issuer.
    #[max_len(10)]
    pub symbol: String,
    /// Optional HTTPS JSON metadata URI for external presentation clients.
    #[max_len(200)]
    pub metadata_uri: String,
}

impl CurrencyState {
    pub fn validate_addresses(&self, program_id: &Pubkey, state_key: &Pubkey) -> Result<()> {
        require_eq!(
            self.version,
            CURRENCY_STATE_VERSION,
            CurrencyError::InvalidVersion
        );
        validate_currency_metadata(&self.name, &self.symbol, &self.metadata_uri)?;
        require_keys_neq!(
            self.issued_mint,
            self.collateral_mint,
            CurrencyError::InvalidMint
        );

        require!(
            is_supported_collateral_mint(&self.collateral_mint),
            CurrencyError::UnsupportedCollateralMint
        );

        let (expected_state, state_bump) =
            Pubkey::find_program_address(&[CURRENCY_SEED, self.issued_mint.as_ref()], program_id);
        require_keys_eq!(*state_key, expected_state, CurrencyError::InvalidState);
        require_eq!(self.state_bump, state_bump, CurrencyError::InvalidBump);

        let (expected_vault, vault_bump) =
            Pubkey::find_program_address(&[VAULT_SEED, state_key.as_ref()], program_id);
        require_keys_eq!(
            self.collateral_vault,
            expected_vault,
            CurrencyError::InvalidVault
        );
        require_eq!(self.vault_bump, vault_bump, CurrencyError::InvalidBump);

        let (expected_authority, authority_bump) =
            Pubkey::find_program_address(&[AUTHORITY_SEED, state_key.as_ref()], program_id);
        require_keys_eq!(
            self.authority,
            expected_authority,
            CurrencyError::InvalidAuthority
        );
        require_eq!(
            self.authority_bump,
            authority_bump,
            CurrencyError::InvalidBump
        );
        Ok(())
    }
}

/// Shared account validation for later mint, redeem and conversion contexts.
/// Anchor's typed accounts enforce owning programs (standard SPL Token v1).
#[derive(Accounts)]
pub struct ValidateCurrency<'info> {
    #[account(
        seeds = [CURRENCY_SEED, issued_mint.key().as_ref()],
        bump = currency.state_bump,
        has_one = issued_mint @ CurrencyError::InvalidMint,
        has_one = collateral_mint @ CurrencyError::InvalidCollateralMint,
        has_one = collateral_vault @ CurrencyError::InvalidVault,
    )]
    pub currency: Account<'info, CurrencyState>,
    #[account(
        constraint = issued_mint.decimals == CURRENCY_DECIMALS @ CurrencyError::InvalidDecimals,
        constraint = issued_mint.mint_authority ==
            anchor_lang::solana_program::program_option::COption::Some(currency.authority)
            @ CurrencyError::InvalidAuthority,
        constraint = issued_mint.freeze_authority.is_none() @ CurrencyError::InvalidFreezeAuthority,
    )]
    pub issued_mint: Account<'info, Mint>,
    #[account(
        constraint = collateral_mint.decimals == CURRENCY_DECIMALS @ CurrencyError::InvalidDecimals,
        constraint = issued_mint.key() != collateral_mint.key() @ CurrencyError::InvalidMint,
    )]
    pub collateral_mint: Account<'info, Mint>,
    #[account(
        mut,
        seeds = [VAULT_SEED, currency.key().as_ref()],
        bump = currency.vault_bump,
        constraint = collateral_vault.mint == currency.collateral_mint @ CurrencyError::InvalidCollateralMint,
        constraint = collateral_vault.owner == currency.authority @ CurrencyError::InvalidVaultAuthority,
        constraint = collateral_vault.delegate.is_none() @ CurrencyError::InvalidVaultDelegate,
        constraint = collateral_vault.close_authority.is_none() @ CurrencyError::InvalidVaultCloseAuthority,
    )]
    pub collateral_vault: Account<'info, TokenAccount>,
    /// CHECK: Address and signer PDA seeds are verified; never trust as an external signer.
    #[account(
        seeds = [AUTHORITY_SEED, currency.key().as_ref()],
        bump = currency.authority_bump,
        address = currency.authority @ CurrencyError::InvalidAuthority
    )]
    pub authority: UncheckedAccount<'info>,
    pub token_program: Program<'info, Token>,
}

impl<'info> ValidateCurrency<'info> {
    pub fn validate(&self, program_id: &Pubkey) -> Result<()> {
        validate_collateral(
            &self.collateral_mint.key(),
            self.collateral_mint.decimals,
            &self.token_program.key(),
        )?;
        self.currency
            .validate_addresses(program_id, &self.currency.key())
    }
}

#[error_code]
pub enum CurrencyError {
    #[msg("Unsupported currency state version")]
    InvalidVersion,
    #[msg("Currency state does not match issued mint")]
    InvalidState,
    #[msg("Invalid issued or collateral mint")]
    InvalidMint,
    #[msg("Collateral mint mismatch")]
    InvalidCollateralMint,
    #[msg("Collateral mint is not in the configured test-USDC allowlist")]
    UnsupportedCollateralMint,
    #[msg("Collateral vault mismatch")]
    InvalidVault,
    #[msg("Currency authority PDA mismatch")]
    InvalidAuthority,
    #[msg("Stored PDA bump mismatch")]
    InvalidBump,
    #[msg("Currency and collateral mint decimals must be six")]
    InvalidDecimals,
    #[msg("Issued mint freeze authority is not allowed")]
    InvalidFreezeAuthority,
    #[msg("Vault token owner is not the currency authority PDA")]
    InvalidVaultAuthority,
    #[msg("Vault token delegate is not allowed")]
    InvalidVaultDelegate,
    #[msg("Vault close authority is not allowed")]
    InvalidVaultCloseAuthority,
    #[msg("Redeeming zero tokens is not allowed")]
    ZeroAmount,
    #[msg("Holder does not own the supplied token account")]
    InvalidHolder,
    #[msg("Holder has insufficient issued tokens")]
    InsufficientHolderBalance,
    #[msg("Issued mint has insufficient outstanding supply")]
    InsufficientSupply,
    #[msg("Currency name must be 1-32 bytes with no surrounding whitespace or control characters")]
    InvalidName,
    #[msg("Currency symbol must be 1-10 uppercase alphanumeric characters")]
    InvalidSymbol,
    #[msg("Metadata URI must be empty or an HTTPS URL no longer than 200 bytes")]
    InvalidMetadataUri,
    #[msg("Collateral vault has insufficient funds")]
    InsufficientReserves,
    #[msg("Currency collateral balance is below outstanding supply")]
    UnderCollateralized,
    #[msg("Arithmetic overflow during token accounting")]
    ArithmeticOverflow,
    #[msg("Only the canonical SPL Token program is supported")]
    InvalidTokenProgram,
}

#[cfg(test)]
mod tests {
    use super::*;

    fn fixture(program_id: Pubkey) -> (CurrencyState, Pubkey) {
        let mint = Pubkey::new_unique();
        let (state, state_bump) =
            Pubkey::find_program_address(&[CURRENCY_SEED, mint.as_ref()], &program_id);
        let (vault, vault_bump) =
            Pubkey::find_program_address(&[VAULT_SEED, state.as_ref()], &program_id);
        let (authority, authority_bump) =
            Pubkey::find_program_address(&[AUTHORITY_SEED, state.as_ref()], &program_id);
        (
            CurrencyState {
                version: CURRENCY_STATE_VERSION,
                creator: Pubkey::new_unique(),
                issued_mint: mint,
                collateral_mint: DEVNET_TEST_USDC_MINT,
                collateral_vault: vault,
                authority,
                state_bump,
                vault_bump,
                authority_bump,
                name: "Campus Dollar".to_owned(),
                symbol: "CAMP".to_owned(),
                metadata_uri: "https://example.com/camp.json".to_owned(),
            },
            state,
        )
    }

    #[test]
    fn canonical_collateral_policy_rejects_substitutions() {
        let token = anchor_spl::token::ID;
        assert!(validate_collateral(&DEVNET_TEST_USDC_MINT, 6, &token).is_ok());
        assert!(validate_collateral(&Pubkey::new_unique(), 6, &token).is_err());
        assert!(validate_collateral(&DEVNET_TEST_USDC_MINT, 9, &token).is_err());
        assert!(validate_collateral(&DEVNET_TEST_USDC_MINT, 0, &token).is_err());
        assert!(validate_collateral(&DEVNET_TEST_USDC_MINT, 6, &Pubkey::new_unique()).is_err());
    }

    #[test]
    fn currency_metadata_is_bounded_and_deterministic() {
        assert!(validate_currency_metadata("Campus Dollar", "CAMP", "").is_ok());
        assert!(validate_currency_metadata(
            "Campus Dollar",
            "CAMP1",
            "https://example.com/camp.json"
        )
        .is_ok());
        assert!(validate_currency_metadata("", "CAMP", "").is_err());
        assert!(validate_currency_metadata(" Campus Dollar", "CAMP", "").is_err());
        assert!(validate_currency_metadata("Campus Dollar", "camp", "").is_err());
        assert!(validate_currency_metadata("Campus Dollar", "CAMP-USD", "").is_err());
        assert!(validate_currency_metadata("Campus Dollar", "CAMP", "http://example.com").is_err());
        assert!(validate_currency_metadata(&"x".repeat(33), "CAMP", "").is_err());
    }

    #[test]
    fn rejects_collateral_mutation_even_with_valid_pdas() {
        let program = Pubkey::new_unique();
        let (mut currency, state) = fixture(program);
        currency.collateral_mint = Pubkey::new_unique();
        assert!(currency.validate_addresses(&program, &state).is_err());
    }

    #[test]
    fn accepts_valid_pdas() {
        let program = Pubkey::new_unique();
        let (currency, state) = fixture(program);
        assert!(currency.validate_addresses(&program, &state).is_ok());
    }

    #[test]
    fn rejects_cross_currency_vault() {
        let program = Pubkey::new_unique();
        let (mut first, state) = fixture(program);
        let (second, _) = fixture(program);
        first.collateral_vault = second.collateral_vault;
        assert!(first.validate_addresses(&program, &state).is_err());
    }

    #[test]
    fn rejects_substituted_issued_mint() {
        let program = Pubkey::new_unique();
        let (mut currency, state) = fixture(program);
        currency.issued_mint = Pubkey::new_unique();
        assert!(currency.validate_addresses(&program, &state).is_err());
    }

    #[test]
    fn rejects_wrong_program_id() {
        let program = Pubkey::new_unique();
        let (currency, state) = fixture(program);
        assert!(currency
            .validate_addresses(&Pubkey::new_unique(), &state)
            .is_err());
    }

    #[test]
    fn rejects_substituted_authority() {
        let program = Pubkey::new_unique();
        let (mut currency, state) = fixture(program);
        currency.authority = Pubkey::new_unique();
        assert!(currency.validate_addresses(&program, &state).is_err());
    }

    #[test]
    fn rejects_wrong_bump_and_version() {
        let program = Pubkey::new_unique();
        let (mut currency, state) = fixture(program);
        currency.vault_bump = currency.vault_bump.wrapping_add(1);
        assert!(currency.validate_addresses(&program, &state).is_err());
        let (mut currency, state) = fixture(program);
        currency.version = CURRENCY_STATE_VERSION.wrapping_add(1);
        assert!(currency.validate_addresses(&program, &state).is_err());
    }

    #[test]
    fn rejects_collateral_equal_to_issued_mint() {
        let program = Pubkey::new_unique();
        let (mut currency, state) = fixture(program);
        currency.collateral_mint = currency.issued_mint;
        assert!(currency.validate_addresses(&program, &state).is_err());
    }
}
