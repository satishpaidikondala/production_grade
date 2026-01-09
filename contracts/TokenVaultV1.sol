// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol";
import "@openzeppelin/contracts-upgradeable/proxy/utils/UUPSUpgradeable.sol";
import "@openzeppelin/contracts-upgradeable/access/AccessControlUpgradeable.sol";
import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

/**
 * @title TokenVaultV1
 * @dev V1 implementation of the TokenVault system using UUPS proxy pattern.
 * Supports deposits, withdrawals, and fee management.
 */
contract TokenVaultV1 is Initializable, UUPSUpgradeable, AccessControlUpgradeable {
    using SafeERC20 for IERC20;

    bytes32 public constant UPGRADER_ROLE = keccak256("UPGRADER_ROLE");

    // Storage
    IERC20 public token;
    uint256 public depositFee; // Basis points (e.g., 500 = 5%)
    mapping(address => uint256) private _balances; // User balances
    uint256 public totalDeposits; // Total deposited amount

    // Storage gap for V2 upgrade
    uint256[46] private __gap;

    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor() {
        _disableInitializers();
    }

    /**
     * @dev Initializes the contract.
     * @param _token Address of the ERC20 token to manage.
     * @param _admin Address of the admin.
     * @param _depositFee Deposit fee in basis points.
     */
    function initialize(address _token, address _admin, uint256 _depositFee) external initializer {
        __AccessControl_init();
        __UUPSUpgradeable_init();

        token = IERC20(_token);
        depositFee = _depositFee;

        _grantRole(DEFAULT_ADMIN_ROLE, _admin);
        _grantRole(UPGRADER_ROLE, _admin);
    }

    /**
     * @dev Deposits tokens into the vault.
     * @param amount Amount to deposit.
     */
    function deposit(uint256 amount) external {
        require(amount > 0, "Amount must be greater than 0");
        
        uint256 fee = (amount * depositFee) / 10000;
        uint256 netAmount = amount - fee;

        token.safeTransferFrom(msg.sender, address(this), amount);
        
        _balances[msg.sender] += netAmount;
        totalDeposits += netAmount;
    }

    /**
     * @dev Withdraws tokens from the vault.
     * @param amount Amount to withdraw.
     */
    function withdraw(uint256 amount) external {
        require(amount > 0, "Amount must be greater than 0");
        require(_balances[msg.sender] >= amount, "Insufficient balance");

        _balances[msg.sender] -= amount;
        totalDeposits -= amount;

        token.safeTransfer(msg.sender, amount);
    }

    /**
     * @dev Returns the balance of a user.
     * @param user Address of the user.
     */
    function balanceOf(address user) external view returns (uint256) {
        return _balances[user];
    }

    /**
     * @dev Returns the deposit fee.
     */
    function getDepositFee() external view returns (uint256) {
        return depositFee;
    }

    /**
     * @dev Returns the implementation version.
     */
    function getImplementationVersion() external pure returns (string memory) {
        return "V1";
    }

    /**
     * @dev Authorizes an upgrade.
     * @param newImplementation Address of the new implementation.
     */
    function _authorizeUpgrade(address newImplementation) internal override onlyRole(UPGRADER_ROLE) {}
}
