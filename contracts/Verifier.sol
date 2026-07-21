// SPDX-License-Identifier: GPL-3.0
/*
    Copyright 2021 0KIMS association.

    This file is generated with [snarkJS](https://github.com/iden3/snarkjs).

    snarkJS is a free software: you can redistribute it and/or modify it
    under the terms of the GNU General Public License as published by
    the Free Software Foundation, either version 3 of the License, or
    (at your option) any later version.

    snarkJS is distributed in the hope that it will be useful, but WITHOUT
    ANY WARRANTY; without even the implied warranty of MERCHANTABILITY
    or FITNESS FOR A PARTICULAR PURPOSE. See the GNU General Public
    License for more details.

    You should have received a copy of the GNU General Public License
    along with snarkJS. If not, see <https://www.gnu.org/licenses/>.
*/

pragma solidity >=0.7.0 <0.9.0;

contract Groth16Verifier {
    // Scalar field size
    uint256 constant r    = 21888242871839275222246405745257275088548364400416034343698204186575808495617;
    // Base field size
    uint256 constant q   = 21888242871839275222246405745257275088696311157297823662689037894645226208583;

    // Verification Key data
    uint256 constant alphax  = 6054090115535826183773611057304019267015064001912973011044473189701917834449;
    uint256 constant alphay  = 13493640128920722549746413395515675804032763645593339646951707161650907824048;
    uint256 constant betax1  = 8328685998421284407116220344134733359988912399306500006059570556387173992843;
    uint256 constant betax2  = 5730107709478217468408807982644197300361200790511965188742483420174817106984;
    uint256 constant betay1  = 8743201484368879083196463458884636943711440075300531096434075887228115681546;
    uint256 constant betay2  = 3296360950134756088840791335783741208138397045048801701108757193569103728222;
    uint256 constant gammax1 = 11559732032986387107991004021392285783925812861821192530917403151452391805634;
    uint256 constant gammax2 = 10857046999023057135944570762232829481370756359578518086990519993285655852781;
    uint256 constant gammay1 = 4082367875863433681332203403145435568316851327593401208105741076214120093531;
    uint256 constant gammay2 = 8495653923123431417604973247489272438418190587263600148770280649306958101930;
    uint256 constant deltax1 = 13829818004909530997065471540038688105777279276119807651397779614372681606174;
    uint256 constant deltax2 = 12047206442196344049375728092251935830427117135518662542954407740860890751973;
    uint256 constant deltay1 = 8346595599642521294838254685838404055168283540050059688728662908925416357949;
    uint256 constant deltay2 = 17418991202195402754862279124962143558694955695082134950451144031676044976795;

    
    uint256 constant IC0x = 5105508357063668227891200196765163541726364102112774128543566631141867548032;
    uint256 constant IC0y = 11857673672652408127404177096553701974153831690868138778128456994315336114209;
    
    uint256 constant IC1x = 20987688158297379390997329998280999101652795761216306788087166521041031589703;
    uint256 constant IC1y = 17582868381224944431000805197149387922651689346048706700811456935880345018569;
    
    uint256 constant IC2x = 3740822238721767426472260951000653140913623332259340198720239113999931924326;
    uint256 constant IC2y = 12888832047336986376883918886813692761739918752031760219064441756696512407151;
    
    uint256 constant IC3x = 5386140888312167853775932239328163124309659715973031308842736913071907414613;
    uint256 constant IC3y = 9591310911432678635380779556343419072405398736078748012573059744999822088619;
    
    uint256 constant IC4x = 9918611649675400476552498784589709242826453545963750862359034507041023867658;
    uint256 constant IC4y = 1003438148805924095390963224310760197629646085483681456235464201508643863183;
    
    uint256 constant IC5x = 6316248123676386543833061962257094144157450572371407918533803933155188662161;
    uint256 constant IC5y = 8162294960155796003551039920752069198972377941973855026433202618517742928147;
    
    uint256 constant IC6x = 17425256820035326431528859693958412679597204091299892720217380786098891716149;
    uint256 constant IC6y = 18457072255167329105893903798499735499221366927225334880128701043078834257897;
    
    uint256 constant IC7x = 5912390325253634996609087629576886922742953200648270153260341205108870274320;
    uint256 constant IC7y = 5342548838169169545670292722377254502742135016478348133180064443919429758138;
    
    uint256 constant IC8x = 12315438220502130392915535209645397218728472119815311401078914564112162785022;
    uint256 constant IC8y = 3547084736027308831096496023925532686747390966982897195734900052754859170103;
    
    uint256 constant IC9x = 16413642699372755402640868451233972324451988322598327185136543320081494855666;
    uint256 constant IC9y = 15559556166793333593970324195197276903484291120516454068760193714663026143381;
    
    uint256 constant IC10x = 13688669049432481970271568459178899186895213115654219487778127023536748279573;
    uint256 constant IC10y = 10489359300331795291271835527401477682782068134318023179780021761415142529728;
    
    uint256 constant IC11x = 9060761598271718085051633614358970508378480404339648602460338436292426922637;
    uint256 constant IC11y = 6942810046077272691904803692547250057220005746914592507720027506739713198451;
    
    uint256 constant IC12x = 19976505560653968143265315029582800377997004145815004713682754770955289355616;
    uint256 constant IC12y = 9166438018671168603414456707512228441666688243353956623826892811596109218;
    
    uint256 constant IC13x = 7001159818549503413354667008553157479042518249064269359655957984557849380611;
    uint256 constant IC13y = 9141317479210122105783951780690536199344709403953960376621523797717213971181;
    
    uint256 constant IC14x = 7050456017197227646826504744335447659145183718928223931809389441479344812035;
    uint256 constant IC14y = 11987271146508199206510402071464476533172422915634169157324561288310970369463;
    
    uint256 constant IC15x = 4797369517214389424512477958445411377754532857552893600597872554520609961454;
    uint256 constant IC15y = 8037758439771394270856959274225161783668830508674403511301250158017061930829;
    
    uint256 constant IC16x = 354463042425166693496311040431379174925191473898566038250997680550918654942;
    uint256 constant IC16y = 9284785754586118976054900572222938886922489243321935800766006110065773087658;
    
    uint256 constant IC17x = 1343182747471788995829554766103754295642202882608940495597166603457913100274;
    uint256 constant IC17y = 6901491274732907474278232851416601416216065151873123048593341961209458051358;
    
    uint256 constant IC18x = 4954672572516853588875029078417782161411376642304588385089693262349038168304;
    uint256 constant IC18y = 18011607203949454515881379512494914156843240044637541649254478094064195815812;
    
    uint256 constant IC19x = 7731346082850388902675627866312644278934660527591697324419295479156698183985;
    uint256 constant IC19y = 7268154192424809483404673937918126207764902534855921751093995469062017363731;
    
    uint256 constant IC20x = 7100539600854340239199379989967428425497637736273873102921227274930813682428;
    uint256 constant IC20y = 16242150678585206354273019633947647085616340344255014134888635604583853700884;
    
    uint256 constant IC21x = 9016185970200423933744708044081835836154003337411392912542033346155508389194;
    uint256 constant IC21y = 16070076809094691652246349731455624991456885687088388153975788945223294623977;
    
 
    // Memory data
    uint16 constant pVk = 0;
    uint16 constant pPairing = 128;

    uint16 constant pLastMem = 896;

    function verifyProof(uint[2] calldata _pA, uint[2][2] calldata _pB, uint[2] calldata _pC, uint[21] calldata _pubSignals) public view returns (bool) {
        assembly {
            function checkField(v) {
                if iszero(lt(v, r)) {
                    mstore(0, 0)
                    return(0, 0x20)
                }
            }
            
            // G1 function to multiply a G1 value(x,y) to value in an address
            function g1_mulAccC(pR, x, y, s) {
                let success
                let mIn := mload(0x40)
                mstore(mIn, x)
                mstore(add(mIn, 32), y)
                mstore(add(mIn, 64), s)

                success := staticcall(sub(gas(), 2000), 7, mIn, 96, mIn, 64)

                if iszero(success) {
                    mstore(0, 0)
                    return(0, 0x20)
                }

                mstore(add(mIn, 64), mload(pR))
                mstore(add(mIn, 96), mload(add(pR, 32)))

                success := staticcall(sub(gas(), 2000), 6, mIn, 128, pR, 64)

                if iszero(success) {
                    mstore(0, 0)
                    return(0, 0x20)
                }
            }

            function checkPairing(pA, pB, pC, pubSignals, pMem) -> isOk {
                let _pPairing := add(pMem, pPairing)
                let _pVk := add(pMem, pVk)

                mstore(_pVk, IC0x)
                mstore(add(_pVk, 32), IC0y)

                // Compute the linear combination vk_x
                
                g1_mulAccC(_pVk, IC1x, IC1y, calldataload(add(pubSignals, 0)))
                
                g1_mulAccC(_pVk, IC2x, IC2y, calldataload(add(pubSignals, 32)))
                
                g1_mulAccC(_pVk, IC3x, IC3y, calldataload(add(pubSignals, 64)))
                
                g1_mulAccC(_pVk, IC4x, IC4y, calldataload(add(pubSignals, 96)))
                
                g1_mulAccC(_pVk, IC5x, IC5y, calldataload(add(pubSignals, 128)))
                
                g1_mulAccC(_pVk, IC6x, IC6y, calldataload(add(pubSignals, 160)))
                
                g1_mulAccC(_pVk, IC7x, IC7y, calldataload(add(pubSignals, 192)))
                
                g1_mulAccC(_pVk, IC8x, IC8y, calldataload(add(pubSignals, 224)))
                
                g1_mulAccC(_pVk, IC9x, IC9y, calldataload(add(pubSignals, 256)))
                
                g1_mulAccC(_pVk, IC10x, IC10y, calldataload(add(pubSignals, 288)))
                
                g1_mulAccC(_pVk, IC11x, IC11y, calldataload(add(pubSignals, 320)))
                
                g1_mulAccC(_pVk, IC12x, IC12y, calldataload(add(pubSignals, 352)))
                
                g1_mulAccC(_pVk, IC13x, IC13y, calldataload(add(pubSignals, 384)))
                
                g1_mulAccC(_pVk, IC14x, IC14y, calldataload(add(pubSignals, 416)))
                
                g1_mulAccC(_pVk, IC15x, IC15y, calldataload(add(pubSignals, 448)))
                
                g1_mulAccC(_pVk, IC16x, IC16y, calldataload(add(pubSignals, 480)))
                
                g1_mulAccC(_pVk, IC17x, IC17y, calldataload(add(pubSignals, 512)))
                
                g1_mulAccC(_pVk, IC18x, IC18y, calldataload(add(pubSignals, 544)))
                
                g1_mulAccC(_pVk, IC19x, IC19y, calldataload(add(pubSignals, 576)))
                
                g1_mulAccC(_pVk, IC20x, IC20y, calldataload(add(pubSignals, 608)))
                
                g1_mulAccC(_pVk, IC21x, IC21y, calldataload(add(pubSignals, 640)))
                

                // -A
                mstore(_pPairing, calldataload(pA))
                mstore(add(_pPairing, 32), mod(sub(q, calldataload(add(pA, 32))), q))

                // B
                mstore(add(_pPairing, 64), calldataload(pB))
                mstore(add(_pPairing, 96), calldataload(add(pB, 32)))
                mstore(add(_pPairing, 128), calldataload(add(pB, 64)))
                mstore(add(_pPairing, 160), calldataload(add(pB, 96)))

                // alpha1
                mstore(add(_pPairing, 192), alphax)
                mstore(add(_pPairing, 224), alphay)

                // beta2
                mstore(add(_pPairing, 256), betax1)
                mstore(add(_pPairing, 288), betax2)
                mstore(add(_pPairing, 320), betay1)
                mstore(add(_pPairing, 352), betay2)

                // vk_x
                mstore(add(_pPairing, 384), mload(add(pMem, pVk)))
                mstore(add(_pPairing, 416), mload(add(pMem, add(pVk, 32))))


                // gamma2
                mstore(add(_pPairing, 448), gammax1)
                mstore(add(_pPairing, 480), gammax2)
                mstore(add(_pPairing, 512), gammay1)
                mstore(add(_pPairing, 544), gammay2)

                // C
                mstore(add(_pPairing, 576), calldataload(pC))
                mstore(add(_pPairing, 608), calldataload(add(pC, 32)))

                // delta2
                mstore(add(_pPairing, 640), deltax1)
                mstore(add(_pPairing, 672), deltax2)
                mstore(add(_pPairing, 704), deltay1)
                mstore(add(_pPairing, 736), deltay2)


                let success := staticcall(sub(gas(), 2000), 8, _pPairing, 768, _pPairing, 0x20)

                isOk := and(success, mload(_pPairing))
            }

            let pMem := mload(0x40)
            mstore(0x40, add(pMem, pLastMem))

            // Validate that all evaluations ∈ F
            
            checkField(calldataload(add(_pubSignals, 0)))
            
            checkField(calldataload(add(_pubSignals, 32)))
            
            checkField(calldataload(add(_pubSignals, 64)))
            
            checkField(calldataload(add(_pubSignals, 96)))
            
            checkField(calldataload(add(_pubSignals, 128)))
            
            checkField(calldataload(add(_pubSignals, 160)))
            
            checkField(calldataload(add(_pubSignals, 192)))
            
            checkField(calldataload(add(_pubSignals, 224)))
            
            checkField(calldataload(add(_pubSignals, 256)))
            
            checkField(calldataload(add(_pubSignals, 288)))
            
            checkField(calldataload(add(_pubSignals, 320)))
            
            checkField(calldataload(add(_pubSignals, 352)))
            
            checkField(calldataload(add(_pubSignals, 384)))
            
            checkField(calldataload(add(_pubSignals, 416)))
            
            checkField(calldataload(add(_pubSignals, 448)))
            
            checkField(calldataload(add(_pubSignals, 480)))
            
            checkField(calldataload(add(_pubSignals, 512)))
            
            checkField(calldataload(add(_pubSignals, 544)))
            
            checkField(calldataload(add(_pubSignals, 576)))
            
            checkField(calldataload(add(_pubSignals, 608)))
            
            checkField(calldataload(add(_pubSignals, 640)))
            

            // Validate all evaluations
            let isValid := checkPairing(_pA, _pB, _pC, _pubSignals, pMem)

            mstore(0, isValid)
             return(0, 0x20)
         }
     }
 }
